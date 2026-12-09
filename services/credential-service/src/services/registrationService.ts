import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import {
  HOST_COLLEGE_NAME,
  isHostCollegeName,
  isValidTransactionId12,
  normalizeIndianPhoneToE164,
} from '../lib/registrationValidation.js';
import {
  sanitizeStorageFileName,
  validateUploadedFileBuffer,
} from '../storage/googleDriveService.js';
import { enqueueAcknowledgementEmail } from './emailQueueService.js';
import {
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
  acceptedTermsAndPrivacy: boolean;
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

export type RegistrationClosureReason =
  | 'open'
  | 'manual_closed'
  | 'deadline_reached'
  | 'capacity_reached';

export async function getCentralizedRegistrationStatus() {
  const supabase = getSupabaseAdmin();

  const [{ data: cfgRaw }, { data: teams, error: teamsErr }] = await Promise.all([
    supabase.from('event_config').select('*').limit(1).maybeSingle(),
    supabase
      .from('teams')
      .select('team_size')
      .neq('registration_status', 'rejected')
      .in('upload_status', ['submitted', 'payment_pending', 'payment_verified']),
  ]);

  if (teamsErr) {
    throw new Error(`Failed to load registration stats: ${teamsErr.message}`);
  }

  const config = cfgRaw as {
    id?: string;
    registration_open?: boolean;
    closure_reason?: RegistrationClosureReason;
    closed_at?: string | null;
    registration_closes_at?: string;
    max_team_size?: number;
  } | null;

  const activeTeams = teams ?? [];
  const totalTeams = activeTeams.length;
  const totalParticipants = activeTeams.reduce((sum, row) => sum + Number(row.team_size ?? 0), 0);
  const maxTeamSize = Number(config?.max_team_size ?? 4);
  const closesAtStr = String(config?.registration_closes_at ?? '2027-01-05T23:59:59+05:30');
  const deadlineMs = Date.parse(closesAtStr);
  const isDeadlinePassed = Number.isFinite(deadlineMs) && Date.now() > deadlineMs;
  const isCapacityReached = totalParticipants >= MAX_PARTICIPANT_CAPACITY;

  const storedReason = config?.closure_reason;
  const isExplicitlyManualClosed =
    storedReason === 'manual_closed' ||
    (config?.registration_open === false &&
      storedReason !== 'deadline_reached' &&
      storedReason !== 'capacity_reached');

  let effectiveReason: RegistrationClosureReason = 'open';
  if (isExplicitlyManualClosed) {
    // Manual closure takes absolute precedence and never auto-reopens
    effectiveReason = 'manual_closed';
  } else if (isDeadlinePassed) {
    effectiveReason = 'deadline_reached';
  } else if (isCapacityReached) {
    effectiveReason = 'capacity_reached';
  }

  // Persist automatic deadline/capacity closure cleanly so DB stays single source of truth
  if (
    config?.id &&
    effectiveReason !== 'open' &&
    effectiveReason !== 'manual_closed' &&
    (config.registration_open !== false || storedReason !== effectiveReason)
  ) {
    try {
      await supabase
        .from('event_config')
        .update({
          registration_open: false,
          closure_reason: effectiveReason,
          closed_at: config.closed_at ?? new Date().toISOString(),
        })
        .eq('id', config.id);
    } catch {
      // Safe fallback if migration 0012 columns aren't created yet
    }
  }

  if (effectiveReason === 'manual_closed') {
    return {
      registration_status: 'manual_closed' as const,
      status_label: 'Registration Closed',
      closure_reason: 'manual_closed' as const,
      closed_at: config?.closed_at ?? null,
      show_counts: false,
      total_teams: null,
      total_participants: null,
      max_participants: MAX_PARTICIPANT_CAPACITY,
      remaining_participants: null,
      min_remaining_teams: null,
      max_remaining_teams: null,
      final_team_grace_active: false,
      capacity_reached: false,
      registration_open: false,
      registration_closes_at: closesAtStr,
      max_team_size: maxTeamSize,
      raw_total_participants: totalParticipants,
    };
  }

  const remainingParticipants = Math.max(0, MAX_PARTICIPANT_CAPACITY - totalParticipants);
  const statusLabel =
    effectiveReason === 'deadline_reached'
      ? 'Registration Closed – Deadline Reached'
      : effectiveReason === 'capacity_reached'
        ? 'Registration Closed – Capacity Reached'
        : 'Registration Open';

  return {
    registration_status: effectiveReason,
    status_label: statusLabel,
    closure_reason: effectiveReason,
    closed_at: effectiveReason === 'open' ? null : (config?.closed_at ?? null),
    show_counts: true,
    total_teams: totalTeams,
    total_participants: totalParticipants,
    max_participants: MAX_PARTICIPANT_CAPACITY,
    remaining_participants: remainingParticipants,
    min_remaining_teams: isCapacityReached ? 0 : Math.ceil(remainingParticipants / maxTeamSize),
    max_remaining_teams: isCapacityReached ? 0 : remainingParticipants,
    final_team_grace_active:
      effectiveReason === 'open' &&
      totalParticipants >= MAX_PARTICIPANT_CAPACITY - 3 &&
      totalParticipants < MAX_PARTICIPANT_CAPACITY,
    capacity_reached: isCapacityReached,
    registration_open: effectiveReason === 'open',
    registration_closes_at: closesAtStr,
    max_team_size: maxTeamSize,
    raw_total_participants: totalParticipants,
  };
}

export async function getPublicRegistrationStats() {
  const state = await getCentralizedRegistrationStatus();
  const { max_team_size: _mts, raw_total_participants: _raw, ...publicPayload } = state;
  return publicPayload;
}

export async function checkRegistrationAvailability(params: {
  teamName?: string;
  usernames?: string[];
  emails?: string[];
  transactionId?: string;
}) {
  const supabase = getSupabaseAdmin();
  const cleanTeam = params.teamName?.trim() || null;
  const cleanUsernames = (params.usernames ?? []).map((u) => u.trim().toLowerCase()).filter(Boolean);
  const cleanEmails = (params.emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean);
  const cleanTx = params.transactionId?.trim() || null;

  const { data, error } = await supabase.rpc('check_registration_availability', {
    p_team_name: cleanTeam,
    p_usernames: cleanUsernames,
    p_emails: cleanEmails,
    p_transaction_id: cleanTx,
  });

  if (error) {
    throw new Error(`Availability check failed: ${error.message}`);
  }

  const raw = data as {
    team_name_taken: boolean;
    transaction_id_taken: boolean;
    taken_usernames: string[];
    taken_emails: string[];
  };

  // Defense in depth: return only lowercased inputs that matched, never raw DB strings/PII
  const takenUsernameSet = new Set((raw.taken_usernames ?? []).map((u) => u.trim().toLowerCase()));
  const takenEmailSet = new Set((raw.taken_emails ?? []).map((e) => e.trim().toLowerCase()));

  return {
    team_name_taken: Boolean(raw.team_name_taken),
    transaction_id_taken: Boolean(raw.transaction_id_taken),
    taken_usernames: cleanUsernames.filter((u) => takenUsernameSet.has(u)),
    taken_emails: cleanEmails.filter((e) => takenEmailSet.has(e)),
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

  const centralState = await getCentralizedRegistrationStatus();
  if (centralState.registration_status !== 'open') {
    throw new Error(centralState.status_label);
  }

  // Idempotent resume if client retries the same registration submission while registration is open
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

  const teamSize = input.participants.length;
  const minSize = Number(config.min_team_size ?? 1);
  const maxSize = Number(config.max_team_size ?? 4);
  if (teamSize < minSize || teamSize > maxSize) {
    throw new Error(`Team size must be between ${minSize} and ${maxSize} participants`);
  }

  // Enforce 2,000-participant capacity including recent active `uploading` sessions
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
    throw new Error(capacityCheck.reason ?? 'Registration Closed – Capacity Reached');
  }

  const feePerParticipant = Number(config.fee_per_participant_inr ?? 250);
  const expectedAmountInr = teamSize * feePerParticipant;

  if (!input.acceptedTermsAndPrivacy) {
    throw new Error('You must accept the Terms & Conditions and Privacy Policy before submitting');
  }

  if (!isValidTransactionId12(input.transactionId)) {
    throw new Error('Payment Transaction ID must be exactly 12 numeric digits');
  }

  if (
    input.teamCategory === 'external' &&
    (isHostCollegeName(input.collegeName) ||
      input.participants.some((p) => isHostCollegeName(p.college_name)))
  ) {
    throw new Error(
      `External teams cannot register using "${HOST_COLLEGE_NAME}" as their college name`
    );
  }

  const normalizedPhones = input.participants.map((p) => normalizeIndianPhoneToE164(p.phone_number));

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
  const policyAcceptedAt = new Date().toISOString();

  const baseTeamInsert = {
    registration_reference: regRef,
    team_name: input.teamName.trim(),
    team_category: input.teamCategory,
    team_size: teamSize,
    college_name:
      input.teamCategory === 'internal' ? HOST_COLLEGE_NAME : input.collegeName.trim(),
    leader_name: leader.full_name.trim(),
    leader_email: leader.email.trim(),
    leader_phone: normalizedPhones[input.participants.findIndex((p) => p.is_leader)],
    transaction_id: input.transactionId.trim(),
    expected_amount_inr: expectedAmountInr,
    payment_status: 'pending_verification',
    registration_status: 'pending_verification',
    upload_status: 'uploading',
    idempotency_key: idempotencyKey,
  };

  let { data: teamRow, error: teamInsertErr } = await supabase
    .from('teams')
    .insert({
      ...baseTeamInsert,
      terms_accepted: true,
      privacy_policy_accepted: true,
      policy_accepted_at: policyAcceptedAt,
    })
    .select('id')
    .single();

  if (teamInsertErr && /terms_accepted|privacy_policy_accepted|policy_accepted_at/i.test(teamInsertErr.message)) {
    // Graceful fallback if migration 0011 has not yet been applied
    const retry = await supabase
      .from('teams')
      .insert(baseTeamInsert)
      .select('id')
      .single();
    teamRow = retry.data;
    teamInsertErr = retry.error;
  }

  if (teamInsertErr || !teamRow) {
    if (teamInsertErr?.code === '23505') {
      throw new Error(
        /transaction/i.test(teamInsertErr.message)
          ? `Transaction ID "${input.transactionId.trim()}" has already been submitted`
          : `Team name "${input.teamName.trim()}" is already registered`
      );
    }
    throw new Error('Unable to initialize registration. Please verify your details and retry.');
  }

  const teamId = teamRow.id as string;

  try {
    const participantInserts = input.participants.map((p, idx) => ({
      team_id: teamId,
      full_name: p.full_name.trim(),
      ctf_username: p.ctf_username.trim(),
      college_name:
        input.teamCategory === 'internal' ? HOST_COLLEGE_NAME : p.college_name.trim(),
      phone_number: normalizedPhones[idx],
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
      if (partErr?.code === '23505') {
        if (/ctf_username/i.test(partErr.message)) {
          throw new Error('One of the entered CTF usernames is already registered. Please choose another.');
        }
        if (/email/i.test(partErr.message)) {
          throw new Error('One of the entered email addresses is already registered.');
        }
        throw new Error('Duplicate participant username or email detected.');
      }
      throw new Error('Failed to save participant details. Please retry.');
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

    // Create ONE private team folder directly under CyRA_CTF_2027/ (no nested participant folders)
    const teamFolders = await createTeamFolderViaAppsScript({
      teamId,
      registrationReference: regRef,
      teamName: input.teamName.trim(),
    });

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
    .select('id, registration_reference, team_name, drive_folder_id, upload_status')
    .eq('id', params.teamId)
    .single();

  if (teamErr || !team) {
    throw new Error('Registration team record not found');
  }

  const centralState = await getCentralizedRegistrationStatus();
  if (centralState.registration_status !== 'open') {
    throw new Error(centralState.status_label);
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
  let participantName: string | undefined;
  if (params.documentType === 'college_id') {
    if (!params.participantId) {
      throw new Error('participantId is required for college_id upload');
    }
    const { data: participant, error: partErr } = await supabase
      .from('participants')
      .select('id, full_name, participant_order')
      .eq('id', params.participantId)
      .eq('team_id', params.teamId)
      .single();

    if (partErr || !participant) {
      throw new Error('Matching participant not found in this team');
    }
    participantOrder = participant.participant_order as number;
    participantName = participant.full_name as string;
  }

  const slug = (participantName || `player-${participantOrder || 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `player-${participantOrder || 1}`;

  const storageFileName =
    params.documentType === 'college_id'
      ? `${slug}-id.${extension}`
      : params.documentType === 'payment_proof'
        ? `payment-id.${extension}`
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
        teamName: team.team_name as string,
        driveFolderId: (team.drive_folder_id as string | null) ?? undefined,
        participantId: params.participantId!,
        participantName,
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
        teamName: team.team_name as string,
        driveFolderId: (team.drive_folder_id as string | null) ?? undefined,
        mimeType: params.mimeType,
        originalFileName: params.originalName,
        buffer: params.fileBuffer,
        idempotencyKey: params.idempotencyKey,
      });
    } else {
      uploadedMeta = await uploadAdditionalDocumentViaAppsScript({
        teamId: params.teamId,
        registrationReference: team.registration_reference as string,
        teamName: team.team_name as string,
        driveFolderId: (team.drive_folder_id as string | null) ?? undefined,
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

    console.error('[registration] Document storage bridge error', {
      teamId: params.teamId,
      documentType: params.documentType,
      errMsg,
    });

    throw new Error('Document transfer could not be completed. Please retry submitting.');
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
      'Document verification could not be completed automatically. Please click Submit again to retry.'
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
 * Stage 1 completion of registration workflow:
 * Confirms all required college IDs and payment proof are stored in Google Drive & Supabase,
 * persists the registration as PENDING PAYMENT VERIFICATION (no credentials generated yet),
 * and queues a Stage 1 "Registration Received" confirmation email strictly to the Team Leader.
 */
export async function finalizeTeamRegistration(teamId: string) {
  const supabase = getSupabaseAdmin();

  const [{ data: team, error: teamErr }, centralState] = await Promise.all([
    supabase.from('teams').select('*').eq('id', teamId).single(),
    getCentralizedRegistrationStatus(),
  ]);

  if (teamErr || !team) {
    throw new Error('Registration team record not found');
  }

  const alreadySubmitted =
    team.upload_status === 'payment_pending' || team.upload_status === 'payment_verified';
  if (!alreadySubmitted && centralState.registration_status !== 'open') {
    throw new Error(centralState.status_label);
  }

  const [{ data: participants, error: partErr }, { data: docs, error: docsErr }] = await Promise.all([
    supabase
      .from('participants')
      .select('id, full_name, ctf_username, college_name, is_leader')
      .eq('team_id', teamId)
      .order('participant_order', { ascending: true }),
    supabase
      .from('registration_documents')
      .select('id, document_type, participant_id, upload_status, drive_file_id')
      .eq('team_id', teamId)
      .eq('upload_status', 'uploaded'),
  ]);

  if (partErr || !participants || participants.length === 0) {
    throw new Error('Team participants not found');
  }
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

  if (!alreadySubmitted) {
    await Promise.all([
      supabase
        .from('teams')
        .update({
          upload_status: 'payment_pending',
          payment_status: 'pending_verification',
          registration_status: 'pending_verification',
        })
        .eq('id', teamId),
      supabase
        .from('payments')
        .update({
          verification_status: 'pending_verification',
        })
        .eq('team_id', teamId),
      supabase.from('registration_history').insert({
        team_id: teamId,
        action: 'registration_submitted',
        previous_status: `${team.upload_status}|${team.registration_status}`,
        new_status: 'payment_pending|pending_verification',
        notes: `Stage 1 registration received (${team.team_category}, ${team.team_size} participants, ₹${team.expected_amount_inr}) with ${uploadedDocs.length} private document(s). Awaiting finance payment verification.`,
        actor_email: team.leader_email,
      }),
    ]);
  }

  // Stage 1 email: Registration Received -> Team Leader ONLY (zero credentials released here)
  let acknowledgementSent = false;
  let acknowledgementQueued = false;
  try {
    const ackRes = await enqueueAcknowledgementEmail({
      teamId,
      registrationReference: team.registration_reference as string,
    });
    acknowledgementSent = ackRes.sentImmediately;
    acknowledgementQueued = ackRes.queued;
  } catch (ackErr) {
    console.error('[registration] Stage 1 leader email notice:', ackErr);
  }

  const finalPaymentStatus =
    alreadySubmitted && team.payment_status === 'approved' ? 'approved' : 'pending_verification';
  const finalRegStatus =
    alreadySubmitted && team.registration_status === 'approved' ? 'approved' : 'pending_verification';

  return {
    team_id: team.id as string,
    registration_reference: team.registration_reference as string,
    team_name: team.team_name as string,
    team_category: team.team_category as 'internal' | 'external',
    team_size: team.team_size as number,
    expected_amount_inr: team.expected_amount_inr as number,
    payment_status: finalPaymentStatus as 'pending_verification' | 'approved',
    registration_status: finalRegStatus as 'pending_verification' | 'approved',
    leader_email: team.leader_email as string,
    leader_name: team.leader_name as string,
    acknowledgement_sent: acknowledgementSent,
    acknowledgement_queued: acknowledgementQueued,
    credentials_generated: 0,
    credentials_emails_sent: 0,
    credentials_emails_failed: 0,
    participants: participants.map((p) => ({
      full_name: p.full_name as string,
      ctf_username: p.ctf_username as string,
      college_name: p.college_name as string,
      is_leader: Boolean(p.is_leader),
    })),
  };
}
