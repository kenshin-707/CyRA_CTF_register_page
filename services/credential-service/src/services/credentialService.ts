import { stringify } from 'csv-stringify/sync';
import { getEnv } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { sendResendEmail } from '../email/resendClient.js';
import { buildCredentialEmail } from '../email/templates.js';
import type { AuthenticatedAdmin } from '../security/auth.js';
import { decryptPassword, encryptPassword, generateSecurePassword } from '../security/crypto.js';

export interface GenerateResult {
  generatedCount: number;
  skippedCount: number;
  generatedParticipantIds: string[];
}

export async function generateCredentialsForApprovedParticipants(filter?: {
  teamId?: string;
  participantIds?: string[];
}): Promise<GenerateResult> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  let teamQuery = supabase
    .from('teams')
    .select('id, registration_reference, team_name, team_category, payment_status, registration_status')
    .eq('payment_status', 'approved')
    .eq('registration_status', 'approved');

  if (filter?.teamId) {
    teamQuery = teamQuery.eq('id', filter.teamId);
  }

  const { data: approvedTeams, error: teamErr } = await teamQuery;
  if (teamErr) throw new Error(`Failed to fetch approved teams: ${teamErr.message}`);
  if (!approvedTeams || approvedTeams.length === 0) {
    return { generatedCount: 0, skippedCount: 0, generatedParticipantIds: [] };
  }

  const teamIds = approvedTeams.map((t) => t.id);

  let participantsQuery = supabase
    .from('participants')
    .select('id, team_id, full_name, ctf_username, email')
    .in('team_id', teamIds);

  if (filter?.participantIds && filter.participantIds.length > 0) {
    participantsQuery = participantsQuery.in('id', filter.participantIds);
  }

  const { data: participants, error: partErr } = await participantsQuery;
  if (partErr) throw new Error(`Failed to fetch eligible participants: ${partErr.message}`);
  if (!participants || participants.length === 0) {
    return { generatedCount: 0, skippedCount: 0, generatedParticipantIds: [] };
  }

  const { data: existingCreds, error: credErr } = await supabase
    .from('ctf_credentials')
    .select('participant_id, credential_status')
    .in(
      'participant_id',
      participants.map((p) => p.id)
    );

  if (credErr) throw new Error(`Failed to check existing credentials: ${credErr.message}`);

  const existingSet = new Set(
    (existingCreds ?? [])
      .filter((c) => c.credential_status === 'credentials_generated')
      .map((c) => c.participant_id)
  );

  const generatedParticipantIds: string[] = [];
  let skippedCount = 0;

  for (const participant of participants) {
    if (existingSet.has(participant.id)) {
      skippedCount += 1;
      continue;
    }

    const plaintext = generateSecurePassword(16);
    const { encryptedPassword, keyVersion } = encryptPassword(
      plaintext,
      env.encryptionKeys,
      env.activeKeyVersion
    );

    // Upsert with ignoreDuplicates guards against concurrent duplicate generation
    const { error: insertErr } = await supabase.from('ctf_credentials').upsert(
      {
        participant_id: participant.id,
        team_id: participant.team_id,
        platform_username: participant.ctf_username,
        encrypted_password: encryptedPassword,
        encryption_key_version: keyVersion,
        credential_status: 'credentials_generated',
        email_delivery_status: 'pending',
        platform_provisioning_status: 'platform_account_pending',
        generated_at: new Date().toISOString(),
      },
      { onConflict: 'participant_id', ignoreDuplicates: true }
    );

    if (insertErr) {
      throw new Error(`Failed to persist encrypted credential for ${participant.ctf_username}: ${insertErr.message}`);
    }

    generatedParticipantIds.push(participant.id);
  }

  return {
    generatedCount: generatedParticipantIds.length,
    skippedCount,
    generatedParticipantIds,
  };
}

export interface SendEmailsResult {
  sentCount: number;
  failedCount: number;
  skippedAlreadySentCount: number;
  errors: Array<{ participantId: string; username: string; error: string }>;
}

export async function sendCredentialEmails(options?: {
  teamId?: string;
  participantIds?: string[];
  mode?: 'pending_only' | 'retry_failed' | 'all_unsent';
}): Promise<SendEmailsResult> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();
  const mode = options?.mode ?? 'all_unsent';

  let query = supabase
    .from('ctf_credentials')
    .select(
      `
      id,
      participant_id,
      team_id,
      platform_username,
      encrypted_password,
      encryption_key_version,
      credential_status,
      email_delivery_status,
      email_attempts,
      participants!inner ( id, full_name, email, ctf_username ),
      teams!inner ( id, team_name, registration_reference, registration_status, payment_status )
    `
    )
    .eq('credential_status', 'credentials_generated')
    .eq('teams.registration_status', 'approved')
    .eq('teams.payment_status', 'approved');

  if (options?.teamId) {
    query = query.eq('team_id', options.teamId);
  }
  if (options?.participantIds && options.participantIds.length > 0) {
    query = query.in('participant_id', options.participantIds);
  }

  if (mode === 'pending_only') {
    query = query.eq('email_delivery_status', 'pending');
  } else if (mode === 'retry_failed') {
    query = query.eq('email_delivery_status', 'email_failed');
  }

  const { data: rows, error } = await query;
  if (error) throw new Error(`Failed to query credentials for email dispatch: ${error.message}`);

  let sentCount = 0;
  let failedCount = 0;
  let skippedAlreadySentCount = 0;
  const errors: Array<{ participantId: string; username: string; error: string }> = [];

  for (const row of rows ?? []) {
    if (row.email_delivery_status === 'email_sent') {
      skippedAlreadySentCount += 1;
      continue;
    }

    const participant = Array.isArray(row.participants) ? row.participants[0] : row.participants;
    const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
    if (!participant || !team) continue;

    let plaintextPassword: string;
    try {
      plaintextPassword = decryptPassword(
        row.encrypted_password,
        env.encryptionKeys,
        row.encryption_key_version
      );
    } catch (decryptErr) {
      const msg = decryptErr instanceof Error ? decryptErr.message : 'Decryption failed';
      await supabase
        .from('ctf_credentials')
        .update({
          email_delivery_status: 'email_failed',
          email_attempts: row.email_attempts + 1,
          last_email_error: msg,
        })
        .eq('id', row.id);
      failedCount += 1;
      errors.push({ participantId: row.participant_id, username: row.platform_username, error: msg });
      continue;
    }

    const emailContent = buildCredentialEmail({
      username: row.platform_username,
      password: plaintextPassword,
      participantName: participant.full_name,
      teamName: team.team_name,
      registrationReference: team.registration_reference,
    });

    const attemptNumber = row.email_attempts + 1;
    const idempotencyKey = `cyra-cred-${row.participant_id}-attempt-${attemptNumber}`;

    const sendRes = await sendResendEmail({
      to: participant.email,
      content: emailContent,
      idempotencyKey,
    });

    if (sendRes.success) {
      await supabase
        .from('ctf_credentials')
        .update({
          email_delivery_status: 'email_sent',
          email_attempts: attemptNumber,
          resend_message_id: sendRes.messageId ?? null,
          last_email_error: null,
          email_sent_at: new Date().toISOString(),
        })
        .eq('id', row.id);
      sentCount += 1;
    } else {
      await supabase
        .from('ctf_credentials')
        .update({
          email_delivery_status: 'email_failed',
          email_attempts: attemptNumber,
          last_email_error: sendRes.error ?? 'Unknown Resend error',
        })
        .eq('id', row.id);
      failedCount += 1;
      errors.push({
        participantId: row.participant_id,
        username: row.platform_username,
        error: sendRes.error ?? 'Email delivery failed',
      });
    }
  }

  return { sentCount, failedCount, skippedAlreadySentCount, errors };
}

export async function updatePlatformProvisioningStatus(params: {
  credentialIds: string[];
  status: 'platform_account_pending' | 'platform_account_provisioned';
  adminId: string;
}): Promise<{ updatedCount: number }> {
  const supabase = getSupabaseAdmin();
  const payload =
    params.status === 'platform_account_provisioned'
      ? {
          platform_provisioning_status: params.status,
          provisioned_at: new Date().toISOString(),
          provisioned_by: params.adminId,
        }
      : {
          platform_provisioning_status: params.status,
          provisioned_at: null,
          provisioned_by: null,
        };

  const { data, error } = await supabase
    .from('ctf_credentials')
    .update(payload)
    .in('id', params.credentialIds)
    .select('id');

  if (error) {
    throw new Error(`Failed to update platform provisioning status: ${error.message}`);
  }

  return { updatedCount: data?.length ?? 0 };
}

export async function listCredentialStatusesSafe(category?: 'internal' | 'external') {
  const supabase = getSupabaseAdmin();

  // Explicitly omit encrypted_password from standard listing queries
  let query = supabase
    .from('ctf_credentials')
    .select(
      `
      id,
      participant_id,
      team_id,
      platform_username,
      encryption_key_version,
      credential_status,
      email_delivery_status,
      platform_provisioning_status,
      email_attempts,
      last_email_error,
      generated_at,
      email_sent_at,
      provisioned_at,
      participants!inner ( full_name, email, college_name, is_leader ),
      teams!inner ( registration_reference, team_name, team_category, registration_status )
    `
    )
    .order('generated_at', { ascending: false });

  if (category) {
    query = query.eq('teams.team_category', category);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Failed to list credential statuses: ${error.message}`);
  return data ?? [];
}

export async function exportCredentialsCsv(params: {
  admin: AuthenticatedAdmin;
  reason: string;
  category?: 'internal' | 'external';
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ csv: string; recordCount: number }> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  let query = supabase
    .from('ctf_credentials')
    .select(
      `
      id,
      platform_username,
      encrypted_password,
      encryption_key_version,
      credential_status,
      email_delivery_status,
      platform_provisioning_status,
      participants!inner ( full_name, email, college_name ),
      teams!inner ( registration_reference, team_name, team_category, registration_status )
    `
    )
    .eq('credential_status', 'credentials_generated')
    .eq('teams.registration_status', 'approved')
    .order('generated_at', { ascending: true });

  if (params.category) {
    query = query.eq('teams.team_category', params.category);
  }

  const { data: rows, error } = await query;
  if (error) throw new Error(`Failed to load credentials for export: ${error.message}`);

  const csvRows = (rows ?? []).map((row) => {
    const participant = Array.isArray(row.participants) ? row.participants[0] : row.participants;
    const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
    const plaintextPassword = decryptPassword(
      row.encrypted_password,
      env.encryptionKeys,
      row.encryption_key_version
    );

    return {
      registration_reference: team?.registration_reference ?? '',
      team_category: team?.team_category ?? '',
      team_name: team?.team_name ?? '',
      participant_name: participant?.full_name ?? '',
      college: participant?.college_name ?? '',
      ctf_username: row.platform_username,
      email: participant?.email ?? '',
      generated_password: plaintextPassword,
      credential_generation_status: row.credential_status,
      email_delivery_status: row.email_delivery_status,
      platform_provisioning_status: row.platform_provisioning_status,
    };
  });

  // Record mandatory export audit log before returning decrypted CSV
  const { error: auditErr } = await supabase.from('credential_export_audit_logs').insert({
    exported_by: params.admin.id,
    exporter_email: params.admin.email,
    export_reason: params.reason,
    record_count: csvRows.length,
    filter_summary: { category: params.category ?? 'all' },
    ip_address: params.ipAddress ?? null,
    user_agent: params.userAgent ?? null,
  });

  if (auditErr) {
    throw new Error(`Export aborted: unable to write mandatory audit log (${auditErr.message})`);
  }

  const csv = stringify(csvRows, {
    header: true,
    columns: [
      { key: 'registration_reference', header: 'Registration Reference' },
      { key: 'team_category', header: 'Team Category' },
      { key: 'team_name', header: 'Team Name' },
      { key: 'participant_name', header: 'Participant Name' },
      { key: 'college', header: 'College' },
      { key: 'ctf_username', header: 'CTF Username' },
      { key: 'email', header: 'Email' },
      { key: 'generated_password', header: 'Generated Password' },
      { key: 'credential_generation_status', header: 'Credential Generation Status' },
      { key: 'email_delivery_status', header: 'Email Delivery Status' },
      { key: 'platform_provisioning_status', header: 'Platform Provisioning Status' },
    ],
  });

  return { csv, recordCount: csvRows.length };
}
