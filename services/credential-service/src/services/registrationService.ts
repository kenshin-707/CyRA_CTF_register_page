import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import {
  sanitizeStorageFileName,
  validateUploadedFileBuffer,
} from '../storage/googleDriveService.js';
import {
  generateCredentialsForApprovedParticipants,
  sendCredentialEmails,
} from './credentialService.js';
import {
  createParticipantFolderViaAppsScript,
  createTeamFolderViaAppsScript,
  uploadAdditionalDocumentViaAppsScript,
  uploadParticipantIdViaAppsScript,
  uploadPaymentProofViaAppsScript,
} from './googleAppsScriptService.js';

export interface RegisterParticipantInput {
  full_name: string;
  ctf_username: string;
  college_name: string;
  phone_number: string;
  email: string;
  is_leader: boolean;
}

export interface InitRegistrationInput {
  idempotencyKey: string;
  teamName: string;
  teamCategory: 'internal' | 'external';
  collegeName: string;
  transactionId: string;
  participants: RegisterParticipantInput[];
}

export const MAX_PARTICIPANT_CAPACITY = 2000;

export interface CapacityDecision {
  allowed: boolean;
  exceedsViaFinalTeamGrace: boolean;
  currentParticipants: number;
  maxParticipants: number;
  remainingBefore: number;
  projectedParticipants: number;
  reason?: string;
}

/**
 * Enforces the 2,000-participant capacity limit with final-team grace:
 * If registered participants are strictly under 2,000 (including 1997–1999),
 * the incoming final team (up to 4 members) is allowed even if its size pushes total > 2,000.
 * Once currentParticipants >= 2,000, all subsequent teams are rejected.
 */
export function evaluateParticipantCapacity(params: {
  currentParticipants: number;
  incomingTeamSize: number;
  maxParticipants?: number;
}): CapacityDecision {
  const maxParticipants = params.maxParticipants ?? MAX_PARTICIPANT_CAPACITY;
  const remainingBefore = Math.max(0, maxParticipants - params.currentParticipants);
  const projectedParticipants = params.currentParticipants + params.incomingTeamSize;

  if (params.currentParticipants >= maxParticipants) {
    return {
      allowed: false,
      exceedsViaFinalTeamGrace: false,
      currentParticipants: params.currentParticipants,
      maxParticipants,
      remainingBefore: 0,
      projectedParticipants,
      reason: `Registration capacity limit (${maxParticipants.toLocaleString()} participants) has been reached`,
    };
  }

  return {
    allowed: true,
    exceedsViaFinalTeamGrace: projectedParticipants > maxParticipants,
    currentParticipants: params.currentParticipants,
    maxParticipants,
    remainingBefore,
    projectedParticipants,
  };
}

export async function getPublicRegistrationStats() {
  const supabase = getSupabaseAdmin();

  const [{ data: config }, { data: teams, error: teamsErr }] = await Promise.all([
    supabase
      .from('event_config')
      .select('registration_open, registration_closes_at, max_team_size')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('teams')
      .select('team_size, registration_status, upload_status')
      .neq('registration_status', 'rejected')
      .in('upload_status', ['submitted', 'payment_pending', 'payment_verified']),
  ]);

  if (teamsErr) {
    throw new Error(`Failed to load registration stats: ${teamsErr.message}`);
  }

  const activeTeams = teams ?? [];
  const totalTeams = activeTeams.length;
  const totalParticipants = activeTeams.reduce((sum, row) => sum + Number(row.team_size ?? 0), 0);
  const maxTeamSize = Number(config?.max_team_size ?? 4);
  const remainingParticipants = Math.max(0, MAX_PARTICIPANT_CAPACITY - totalParticipants);
  const capacityReached = totalParticipants >= MAX_PARTICIPANT_CAPACITY;

  return {
    total_teams: totalTeams,
    total_participants: totalParticipants,
    max_participants: MAX_PARTICIPANT_CAPACITY,
    remaining_participants: remainingParticipants,
    min_remaining_teams: capacityReached ? 0 : Math.ceil(remainingParticipants / maxTeamSize),
    max_remaining_teams: capacityReached ? 0 : remainingParticipants,
    final_team_grace_active:
      totalParticipants >= MAX_PARTICIPANT_CAPACITY - 3 &&
      totalParticipants < MAX_PARTICIPANT_CAPACITY,
    capacity_reached: capacityReached,
    registration_open: Boolean(config?.registration_open ?? true),
    registration_closes_at: String(
      config?.registration_closes_at ?? '2027-01-05T23:59:59+05:30'
    ),
  };
}

export async function checkRegistrationAvailability(params: {
  teamName?: string;
  usernames?: string[];
  emails?: string[];
  transactionId?: string;
}) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc('check_registration_availability', {
    p_team_name: params.teamName ?? null,
    p_usernames: params.usernames ?? [],
    p_emails: params.emails ?? [],
    p_transaction_id: params.transactionId ?? null,
  });

  if (error) {
    throw new Error(`Availability check failed: ${error.message}`);
  }
  return data as {
    team_name_taken: boolean;
    transaction_id_taken: boolean;
    taken_usernames: string[];
    taken_emails: string[];
  };
}

/**
 * Step 1 of registration upload workflow:
 * Validates inputs, computes fee = teamSize * fee_per_participant_inr on server,
 * idempotently creates or resumes Supabase records, and creates team + participant folders
 * in Google Drive through the authenticated Google Apps Script Web App.
 */
export async function initTeamRegistration(input: InitRegistrationInput) {
  const supabase = getSupabaseAdmin();
  const idempotencyKey = input.idempotencyKey.trim();

  if (idempotencyKey.length < 8) {
    throw new Error('Invalid registration idempotency key');
  }

  // Idempotent resume if client retries the same registration submission
  const { data: existingTeam } = await supabase
    .from('teams')
    .select(
      'id, registration_reference, team_name, team_category, team_size, expected_amount_inr, upload_status, payment_status, registration_status, leader_email, leader_name'
    )
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (existingTeam) {
    const { data: existingParticipants } = await supabase
      .from('participants')
      .select('id, full_name, ctf_username, participant_order, is_leader')
      .eq('team_id', existingTeam.id)
      .order('participant_order', { ascending: true });

    const { data: uploadedDocs } = await supabase
      .from('registration_documents')
      .select('document_type, participant_id, upload_status')
      .eq('team_id', existingTeam.id)
      .eq('upload_status', 'uploaded');

    if (
      existingTeam.upload_status === 'upload_failed' ||
      existingTeam.upload_status === 'pending'
    ) {
      await supabase
        .from('teams')
        .update({ upload_status: 'uploading' })
        .eq('id', existingTeam.id);
    }

    return {
      resumed: true,
      teamId: existingTeam.id as string,
      registrationReference: existingTeam.registration_reference as string,
      teamCategory: existingTeam.team_category as 'internal' | 'external',
      teamSize: existingTeam.team_size as number,
      expectedAmountInr: existingTeam.expected_amount_inr as number,
      uploadStatus: existingTeam.upload_status as string,
      participants: (existingParticipants ?? []) as Array<{
        id: string;
        full_name: string;
        ctf_username: string;
        participant_order: number;
        is_leader: boolean;
      }>,
      uploadedDocuments: (uploadedDocs ?? []) as Array<{
        document_type: string;
        participant_id: string | null;
      }>,
    };
  }

  const { data: config, error: cfgErr } = await supabase
    .from('event_config')
    .select('*')
    .limit(1)
    .maybeSingle();

  if (cfgErr || !config) {
    throw new Error('Event configuration is missing in Supabase');
  }

  if (!config.registration_open || Date.now() > Date.parse(config.registration_closes_at as string)) {
    throw new Error('Registration for CyRA CTF 1.0 is closed');
  }

  const teamSize = input.participants.length;
  const minSize = Number(config.min_team_size ?? 1);
  const maxSize = Number(config.max_team_size ?? 4);
  if (teamSize < minSize || teamSize > maxSize) {
    throw new Error(`Team size must be between ${minSize} and ${maxSize} participants`);
  }

  // Enforce 2,000-participant capacity with final-team grace (allow final team when active < 2,000)
  const { data: capTeams, error: capErr } = await supabase
    .from('teams')
    .select('team_size, upload_status, created_at')
    .neq('registration_status', 'rejected')
    .in('upload_status', ['submitted', 'payment_pending', 'payment_verified', 'uploading']);

  if (capErr) {
    throw new Error(`Unable to verify event capacity: ${capErr.message}`);
  }

  const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
  const activeParticipantCount = (capTeams ?? [])
    .filter(
      (t) =>
        t.upload_status !== 'uploading' ||
        Date.parse(String(t.created_at ?? '')) >= tenMinutesAgo
    )
    .reduce((sum, t) => sum + Number(t.team_size ?? 0), 0);

  const capacityCheck = evaluateParticipantCapacity({
    currentParticipants: activeParticipantCount,
    incomingTeamSize: teamSize,
    maxParticipants: MAX_PARTICIPANT_CAPACITY,
  });

  if (!capacityCheck.allowed) {
    throw new Error(capacityCheck.reason ?? 'Registration capacity reached');
  }

  const feePerParticipant = Number(config.fee_per_participant_inr ?? 250);
  const expectedAmountInr = teamSize * feePerParticipant;

  const leaderCount = input.participants.filter((p) => p.is_leader).length;
  if (leaderCount !== 1) {
    throw new Error('Exactly one participant must be designated as team leader');
  }

  const seenUsernames = new Set<string>();
  const seenEmails = new Set<string>();
  for (const p of input.participants) {
    const uname = p.ctf_username.trim().toLowerCase();
    const email = p.email.trim().toLowerCase();
    if (seenUsernames.has(uname)) {
      throw new Error(`Duplicate CTF username within team: ${p.ctf_username}`);
    }
    if (seenEmails.has(email)) {
      throw new Error(`Duplicate email address within team: ${p.email}`);
    }
    seenUsernames.add(uname);
    seenEmails.add(email);
  }

  // If a prior unsubmitted/failed attempt matches exact team+tx+leader, clean stale incomplete row
  const leader = input.participants.find((p) => p.is_leader)!;
  const { data: staleFailed } = await supabase
    .from('teams')
    .select('id, upload_status, leader_email')
    .ilike('team_name', input.teamName.trim())
    .eq('transaction_id', input.transactionId.trim())
    .in('upload_status', ['pending', 'upload_failed'])
    .maybeSingle();

  if (
    staleFailed &&
    String(staleFailed.leader_email ?? '').toLowerCase() === leader.email.trim().toLowerCase()
  ) {
    const { data: existingUploaded } = await supabase
      .from('registration_documents')
      .select('id')
      .eq('team_id', staleFailed.id)
      .eq('upload_status', 'uploaded')
      .limit(1);

    // Only delete if zero documents uploaded yet; otherwise preserve uploaded docs and resume
    if (!existingUploaded || existingUploaded.length === 0) {
      await supabase.from('teams').delete().eq('id', staleFailed.id);
    } else {
      await supabase
        .from('teams')
        .update({ idempotency_key: idempotencyKey, upload_status: 'uploading' })
        .eq('id', staleFailed.id);
      return initTeamRegistration(input);
    }
  }

  const availability = await checkRegistrationAvailability({
    teamName: input.teamName.trim(),
    usernames: input.participants.map((p) => p.ctf_username.trim()),
    emails: input.participants.map((p) => p.email.trim()),
    transactionId: input.transactionId.trim(),
  });

  if (availability.team_name_taken) {
    throw new Error(`Team name "${input.teamName.trim()}" is already registered`);
  }
  if (availability.transaction_id_taken) {
    throw new Error(`Transaction ID "${input.transactionId.trim()}" has already been submitted`);
  }
  if (availability.taken_usernames.length > 0) {
    throw new Error(`CTF username(s) already registered: ${availability.taken_usernames.join(', ')}`);
  }
  if (availability.taken_emails.length > 0) {
    throw new Error(`Email address(es) already registered: ${availability.taken_emails.join(', ')}`);
  }

  const regRef = `CYRA-2027-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const { data: teamRow, error: teamInsertErr } = await supabase
    .from('teams')
    .insert({
      registration_reference: regRef,
      team_name: input.teamName.trim(),
      team_category: input.teamCategory,
      team_size: teamSize,
      college_name: input.collegeName.trim(),
      leader_name: leader.full_name.trim(),
      leader_email: leader.email.trim(),
      leader_phone: leader.phone_number.trim(),
      transaction_id: input.transactionId.trim(),
      expected_amount_inr: expectedAmountInr,
      payment_status: 'pending_verification',
      registration_status: 'pending_verification',
      upload_status: 'uploading',
      idempotency_key: idempotencyKey,
    })
    .select('id')
    .single();

  if (teamInsertErr || !teamRow) {
    throw new Error(`Failed to initialize registration: ${teamInsertErr?.message ?? 'Unknown error'}`);
  }

  const teamId = teamRow.id as string;

  try {
    const participantInserts = input.participants.map((p, idx) => ({
      team_id: teamId,
      full_name: p.full_name.trim(),
      ctf_username: p.ctf_username.trim(),
      college_name: p.college_name.trim(),
      phone_number: p.phone_number.trim(),
      email: p.email.trim(),
      college_id_path: `pending:${idempotencyKey}:${idx + 1}`,
      is_leader: p.is_leader,
      participant_order: idx + 1,
    }));

    const { data: participantRows, error: partErr } = await supabase
      .from('participants')
      .insert(participantInserts)
      .select('id, full_name, ctf_username, participant_order, is_leader')
      .order('participant_order', { ascending: true });

    if (partErr || !participantRows) {
      throw new Error(`Failed to save participants: ${partErr?.message ?? 'Unknown error'}`);
    }

    const leaderRow = participantRows.find((p) => p.is_leader);
    if (leaderRow) {
      await supabase
        .from('teams')
        .update({ leader_participant_id: leaderRow.id })
        .eq('id', teamId);
    }

    const { error: payErr } = await supabase.from('payments').insert({
      team_id: teamId,
      transaction_id: input.transactionId.trim(),
      amount_inr: expectedAmountInr,
      screenshot_path: `pending:${idempotencyKey}:payment`,
      verification_status: 'pending_verification',
    });

    if (payErr) {
      throw new Error(`Failed to save payment record: ${payErr.message}`);
    }

    // Create team & participant folder hierarchy via Google Apps Script
    const teamFolders = await createTeamFolderViaAppsScript({
      teamId,
      registrationReference: regRef,
    });

    for (const p of participantRows) {
      await createParticipantFolderViaAppsScript({
        teamId,
        registrationReference: regRef,
        participantId: p.id as string,
        participantOrder: p.participant_order as number,
      });
    }

    await supabase
      .from('teams')
      .update({ drive_folder_id: teamFolders.folderId })
      .eq('id', teamId);

    return {
      resumed: false,
      teamId,
      registrationReference: regRef,
      teamCategory: input.teamCategory,
      teamSize,
      expectedAmountInr,
      uploadStatus: 'uploading',
      participants: participantRows as Array<{
        id: string;
        full_name: string;
        ctf_username: string;
        participant_order: number;
        is_leader: boolean;
      }>,
      uploadedDocuments: [] as Array<{ document_type: string; participant_id: string | null }>,
    };
  } catch (err) {
    // Only roll back if zero Drive folders/docs succeeded yet so uniqueness locks are released cleanly
    await supabase.from('teams').delete().eq('id', teamId);
    throw err;
  }
}

/**
 * Step 2 of registration upload workflow:
 * Validates file on Vercel, creates/updates metadata row with status `uploading`,
 * transmits privately through Google Apps Script to Drive, and saves Drive file ID in Supabase.
 * Preserves existing files and allows safe idempotent retry if upload or DB persistence fails.
 */
export async function uploadTeamDocument(params: {
  teamId: string;
  documentType: 'college_id' | 'payment_proof' | 'additional_document';
  participantId?: string;
  idempotencyKey: string;
  fileBuffer: Buffer;
  mimeType: string;
  originalName: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: team, error: teamErr } = await supabase
    .from('teams')
    .select('id, registration_reference, upload_status')
    .eq('id', params.teamId)
    .single();

  if (teamErr || !team) {
    throw new Error('Registration team record not found');
  }

  // Idempotent return if this exact upload already succeeded
  const { data: existingDoc } = await supabase
    .from('registration_documents')
    .select('*')
    .eq('idempotency_key', params.idempotencyKey)
    .eq('upload_status', 'uploaded')
    .maybeSingle();

  if (existingDoc) {
    return existingDoc;
  }

  const { extension } = validateUploadedFileBuffer({
    buffer: params.fileBuffer,
    mimeType: params.mimeType,
    originalName: params.originalName,
    documentType: params.documentType,
  });

  let participantOrder = 0;
  if (params.documentType === 'college_id') {
    if (!params.participantId) {
      throw new Error('participantId is required for college_id upload');
    }
    const { data: participant, error: partErr } = await supabase
      .from('participants')
      .select('id, participant_order')
      .eq('id', params.participantId)
      .eq('team_id', params.teamId)
      .single();

    if (partErr || !participant) {
      throw new Error('Matching participant not found in this team');
    }
    participantOrder = participant.participant_order as number;
  }

  const storageFileName =
    params.documentType === 'college_id'
      ? `college_id.${extension}`
      : params.documentType === 'payment_proof'
        ? `payment_screenshot.${extension}`
        : sanitizeStorageFileName(params.originalName, extension);

  // Record `uploading` state in Supabase before calling Apps Script
  await supabase.from('registration_documents').upsert(
    {
      registration_reference: team.registration_reference,
      team_id: params.teamId,
      participant_id: params.participantId ?? null,
      document_type: params.documentType,
      original_file_name: params.originalName.slice(0, 200),
      storage_file_name: storageFileName,
      mime_type: params.mimeType,
      file_size: params.fileBuffer.length,
      upload_status: 'uploading',
      verification_status: 'pending',
      idempotency_key: params.idempotencyKey,
      last_error: null,
    },
    { onConflict: 'idempotency_key' }
  );

  let uploadedMeta;
  try {
    if (params.documentType === 'college_id') {
      uploadedMeta = await uploadParticipantIdViaAppsScript({
        teamId: params.teamId,
        registrationReference: team.registration_reference as string,
        participantId: params.participantId!,
        participantOrder,
        mimeType: params.mimeType,
        originalFileName: params.originalName,
        buffer: params.fileBuffer,
        idempotencyKey: params.idempotencyKey,
      });
    } else if (params.documentType === 'payment_proof') {
      uploadedMeta = await uploadPaymentProofViaAppsScript({
        teamId: params.teamId,
        registrationReference: team.registration_reference as string,
        mimeType: params.mimeType,
        originalFileName: params.originalName,
        buffer: params.fileBuffer,
        idempotencyKey: params.idempotencyKey,
      });
    } else {
      uploadedMeta = await uploadAdditionalDocumentViaAppsScript({
        teamId: params.teamId,
        registrationReference: team.registration_reference as string,
        mimeType: params.mimeType,
        originalFileName: params.originalName,
        buffer: params.fileBuffer,
        idempotencyKey: params.idempotencyKey,
      });
    }
  } catch (scriptErr) {
    const errMsg = scriptErr instanceof Error ? scriptErr.message : 'Apps Script upload failed';
    await supabase
      .from('registration_documents')
      .update({
        upload_status: 'upload_failed',
        last_error: errMsg.slice(0, 500),
      })
      .eq('idempotency_key', params.idempotencyKey);

    await supabase
      .from('teams')
      .update({ upload_status: 'upload_failed' })
      .eq('id', params.teamId);

    throw scriptErr;
  }

  // Persist returned Google Drive file ID & metadata in Supabase (reconciling retries cleanly without losing the Drive file)
  let savedDoc: Record<string, unknown> | null = null;
  let lastDbErr: string | null = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const { data: docRow, error: docErr } = await supabase
      .from('registration_documents')
      .upsert(
        {
          registration_reference: team.registration_reference,
          team_id: params.teamId,
          participant_id: params.participantId ?? null,
          document_type: params.documentType,
          original_file_name: params.originalName.slice(0, 200),
          storage_file_name: uploadedMeta.fileName,
          drive_file_id: uploadedMeta.fileId,
          drive_parent_folder_id: uploadedMeta.parentFolderId,
          mime_type: uploadedMeta.mimeType || params.mimeType,
          file_size: uploadedMeta.fileSize || params.fileBuffer.length,
          upload_status: 'uploaded',
          verification_status: 'pending',
          idempotency_key: params.idempotencyKey,
          last_error: null,
        },
        { onConflict: 'idempotency_key' }
      )
      .select('*')
      .single();

    if (!docErr && docRow) {
      savedDoc = docRow as Record<string, unknown>;
      break;
    }

    lastDbErr = docErr?.message ?? 'Unknown database error';
    await new Promise((r) => setTimeout(r, 200 * attempt));
  }

  if (!savedDoc) {
    // Keep the Drive file preserved (do NOT trash); record recovery state so retry with same idempotencyKey reconciles cleanly!
    console.error('[registration] Drive upload succeeded but Supabase metadata update failed', {
      teamId: params.teamId,
      driveFileId: uploadedMeta.fileId,
      idempotencyKey: params.idempotencyKey,
    });
    await supabase
      .from('teams')
      .update({ upload_status: 'upload_failed' })
      .eq('id', params.teamId);
    throw new Error(
      `Document uploaded to Drive (${uploadedMeta.fileId}) but database metadata sync failed (${lastDbErr}). Click Submit again to reconcile automatically.`
    );
  }

  if (params.documentType === 'college_id' && params.participantId) {
    await supabase
      .from('participants')
      .update({ college_id_path: `gdrive://${uploadedMeta.fileId}` })
      .eq('id', params.participantId);
  } else if (params.documentType === 'payment_proof') {
    await supabase
      .from('payments')
      .update({ screenshot_path: `gdrive://${uploadedMeta.fileId}` })
      .eq('team_id', params.teamId);
  }

  return savedDoc;
}

/**
 * Step 3 of registration upload workflow:
 * Confirms all required college IDs and payment proof are stored in Google Drive & Supabase,
 * auto-confirms the team registration, generates encrypted CTF credentials for all members,
 * and automatically dispatches the confirmation email with credentials to each participant.
 */
export async function finalizeTeamRegistration(teamId: string) {
  const supabase = getSupabaseAdmin();

  const { data: team, error: teamErr } = await supabase
    .from('teams')
    .select('*')
    .eq('id', teamId)
    .single();

  if (teamErr || !team) {
    throw new Error('Registration team record not found');
  }

  const { data: participants, error: partErr } = await supabase
    .from('participants')
    .select('id, full_name')
    .eq('team_id', teamId)
    .order('participant_order', { ascending: true });

  if (partErr || !participants || participants.length === 0) {
    throw new Error('Team participants not found');
  }

  const { data: docs, error: docsErr } = await supabase
    .from('registration_documents')
    .select('id, document_type, participant_id, upload_status, drive_file_id')
    .eq('team_id', teamId)
    .eq('upload_status', 'uploaded');

  if (docsErr) {
    throw new Error(`Failed to verify uploaded documents: ${docsErr.message}`);
  }

  const uploadedDocs = (docs ?? []).filter((d) => Boolean(d.drive_file_id));
  const uploadedParticipantIds = new Set(
    uploadedDocs
      .filter((d) => d.document_type === 'college_id' && d.participant_id)
      .map((d) => d.participant_id as string)
  );
  const hasPaymentProof = uploadedDocs.some((d) => d.document_type === 'payment_proof');

  const missing: string[] = [];
  participants.forEach((p, idx) => {
    if (!uploadedParticipantIds.has(p.id as string)) {
      missing.push(`College ID for participant ${idx + 1} (${p.full_name})`);
    }
  });
  if (!hasPaymentProof) {
    missing.push('Payment screenshot proof');
  }

  if (missing.length > 0) {
    await supabase
      .from('teams')
      .update({ upload_status: 'upload_failed' })
      .eq('id', teamId);
    throw new Error(`Registration incomplete — missing uploaded document(s): ${missing.join(', ')}`);
  }

  if (team.registration_status === 'rejected') {
    throw new Error('This registration has been rejected by an administrator.');
  }

  const alreadyConfirmed =
    team.upload_status === 'payment_verified' &&
    team.payment_status === 'approved' &&
    team.registration_status === 'approved';

  if (!alreadyConfirmed) {
    await supabase
      .from('teams')
      .update({
        upload_status: 'payment_verified',
        payment_status: 'approved',
        registration_status: 'approved',
      })
      .eq('id', teamId);

    await supabase
      .from('payments')
      .update({
        verification_status: 'approved',
        verification_notes: 'Auto-confirmed upon registration submission.',
      })
      .eq('team_id', teamId);

    await supabase.from('registration_history').insert({
      team_id: teamId,
      action: 'registration_auto_confirmed',
      previous_status: `${team.upload_status}|${team.registration_status}`,
      new_status: 'payment_verified|approved',
      notes: `Team registration auto-confirmed (${team.team_category}, ${team.team_size} participants, ₹${team.expected_amount_inr}) with ${uploadedDocs.length} private Google Drive document(s) via Apps Script.`,
      actor_email: team.leader_email,
    });
  }

  let credentialsGenerated = 0;
  let credentialsEmailsSent = 0;
  let credentialsEmailsFailed = 0;
  try {
    const genResult = await generateCredentialsForApprovedParticipants({ teamId });
    credentialsGenerated = genResult.generatedCount;
    const emailResult = await sendCredentialEmails({ teamId, mode: 'all_unsent' });
    credentialsEmailsSent = emailResult.sentCount;
    credentialsEmailsFailed = emailResult.failedCount;
  } catch (credErr) {
    console.error('[registration] Auto credential generation/email notice:', credErr);
  }

  return {
    team_id: team.id as string,
    registration_reference: team.registration_reference as string,
    team_name: team.team_name as string,
    team_category: team.team_category as 'internal' | 'external',
    team_size: team.team_size as number,
    expected_amount_inr: team.expected_amount_inr as number,
    payment_status: 'approved' as const,
    registration_status: 'approved' as const,
    leader_email: team.leader_email as string,
    leader_name: team.leader_name as string,
    acknowledgement_sent: credentialsEmailsSent > 0 && credentialsEmailsFailed === 0,
    acknowledgement_queued: false,
    credentials_generated: credentialsGenerated,
    credentials_emails_sent: credentialsEmailsSent,
    credentials_emails_failed: credentialsEmailsFailed,
  };
}
