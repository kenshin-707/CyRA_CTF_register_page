import { stringify } from 'csv-stringify/sync';
import { getEnv } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { sendResendEmail } from '../email/resendClient.js';
import { buildCredentialEmail } from '../email/templates.js';
import { recordAdminAuditLog } from '../security/audit.js';
import type { AuthenticatedAdmin } from '../security/auth.js';
import { decryptPassword, encryptPassword, generateSecurePassword } from '../security/crypto.js';

export interface GenerateCredentialsOptions {
  teamId?: string;
  participantIds?: string[];
  admin?: AuthenticatedAdmin;
}

export interface SendEmailsOptions {
  teamId?: string;
  participantIds?: string[];
  mode?: 'pending_only' | 'retry_failed' | 'all_unsent';
  admin?: AuthenticatedAdmin;
}

/**
 * Generates unique encrypted credentials for approved participants without existing credentials.
 * Prevents duplicate generation via `UNIQUE(participant_id)` and explicit existing-id filtering.
 */
export async function generateCredentialsForApprovedParticipants(
  options: GenerateCredentialsOptions
): Promise<{ generatedCount: number; skippedCount: number }> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  let participantsQuery = supabase
    .from('participants')
    .select(
      `
      id,
      team_id,
      ctf_username,
      teams!participants_team_id_fkey!inner ( id, registration_status, payment_status )
    `
    )
    .eq('teams.registration_status', 'approved')
    .eq('teams.payment_status', 'approved');

  if (options.teamId) {
    participantsQuery = participantsQuery.eq('team_id', options.teamId);
  }
  if (options.participantIds && options.participantIds.length > 0) {
    participantsQuery = participantsQuery.in('id', options.participantIds);
  }

  const { data: approvedParticipants, error: fetchErr } = await participantsQuery;
  if (fetchErr) {
    throw new Error(`Failed to fetch approved participants: ${fetchErr.message}`);
  }

  if (!approvedParticipants || approvedParticipants.length === 0) {
    return { generatedCount: 0, skippedCount: 0 };
  }

  const participantIds = approvedParticipants.map((p) => p.id as string);
  const { data: existingCreds, error: existingErr } = await supabase
    .from('ctf_credentials')
    .select('participant_id')
    .in('participant_id', participantIds);

  if (existingErr) {
    throw new Error(`Failed to check existing credentials: ${existingErr.message}`);
  }

  const existingSet = new Set((existingCreds ?? []).map((c) => c.participant_id as string));
  const pendingParticipants = approvedParticipants.filter((p) => !existingSet.has(p.id as string));

  if (pendingParticipants.length === 0) {
    return { generatedCount: 0, skippedCount: approvedParticipants.length };
  }

  const inserts = pendingParticipants.map((p) => {
    const plaintextPassword = generateSecurePassword(16);
    const { encryptedPassword, keyVersion } = encryptPassword(
      plaintextPassword,
      env.encryptionKeys,
      env.activeKeyVersion
    );

    return {
      participant_id: p.id,
      team_id: p.team_id,
      platform_username: p.ctf_username,
      encrypted_password: encryptedPassword,
      encryption_key_version: keyVersion,
      credential_status: 'credentials_generated',
      email_delivery_status: 'pending',
      platform_provisioning_status: 'platform_account_pending',
    };
  });

  const { error: insertErr } = await supabase.from('ctf_credentials').insert(inserts);
  if (insertErr) {
    throw new Error(`Failed to persist generated credentials: ${insertErr.message}`);
  }

  if (options.admin) {
    await recordAdminAuditLog({
      actorId: options.admin.id,
      actorEmail: options.admin.email,
      action: 'credentials.generated',
      targetType: 'ctf_credentials',
      targetId: options.teamId ?? null,
      details: {
        generated_count: inserts.length,
        skipped_count: approvedParticipants.length - inserts.length,
      },
    });
  }

  return {
    generatedCount: inserts.length,
    skippedCount: approvedParticipants.length - inserts.length,
  };
}

/**
 * Decrypts and dispatches CTF credential emails individually via Resend.
 * Idempotent: skips any credential already marked `email_sent`.
 */
export async function sendCredentialEmails(options: SendEmailsOptions): Promise<{
  sentCount: number;
  failedCount: number;
  skippedAlreadySentCount: number;
}> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  let credQuery = supabase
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
      participants!inner ( full_name, email ),
      teams!inner ( team_name, registration_reference, leader_name, registration_status, payment_status )
    `
    )
    .eq('credential_status', 'credentials_generated')
    .eq('teams.registration_status', 'approved')
    .eq('teams.payment_status', 'approved');

  if (options.teamId) {
    credQuery = credQuery.eq('team_id', options.teamId);
  }
  if (options.participantIds && options.participantIds.length > 0) {
    credQuery = credQuery.in('participant_id', options.participantIds);
  }

  const { data: rows, error } = await credQuery;
  if (error) {
    throw new Error(`Failed to load credentials for email dispatch: ${error.message}`);
  }

  const { data: contactCfg } = await supabase
    .from('event_config')
    .select('contact_email, contact_phone')
    .limit(1)
    .maybeSingle();

  let sentCount = 0;
  let failedCount = 0;
  let skippedAlreadySentCount = 0;

  for (const row of rows ?? []) {
    if (row.email_delivery_status === 'email_sent') {
      skippedAlreadySentCount += 1;
      continue;
    }

    if (options.mode === 'retry_failed' && row.email_delivery_status !== 'email_failed') {
      continue;
    }
    if (options.mode === 'pending_only' && row.email_delivery_status !== 'pending') {
      continue;
    }

    const participant = Array.isArray(row.participants) ? row.participants[0] : row.participants;
    const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
    if (!participant || !team) continue;

    const plaintextPassword = decryptPassword(
      row.encrypted_password as string,
      env.encryptionKeys,
      row.encryption_key_version as string
    );

    const content = buildCredentialEmail({
      username: row.platform_username as string,
      password: plaintextPassword,
      participantName: participant.full_name as string,
      teamName: team.team_name as string,
      captainName: (team.leader_name as string) || 'Team Captain',
      registrationReference: team.registration_reference as string,
      contactEmail: (contactCfg?.contact_email as string | null) ?? undefined,
      contactPhone: (contactCfg?.contact_phone as string | null) ?? undefined,
    });

    const nextAttempt = Number(row.email_attempts ?? 0) + 1;
    const idempotencyKey = `cyra-cred-${row.participant_id}-attempt-${nextAttempt}`;
    const result = await sendResendEmail({
      to: participant.email as string,
      content,
      idempotencyKey,
    });

    if (result.success) {
      await supabase
        .from('ctf_credentials')
        .update({
          email_delivery_status: 'email_sent',
          email_attempts: nextAttempt,
          resend_message_id: result.messageId ?? null,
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
          email_attempts: nextAttempt,
          last_email_error: result.error ?? 'Unknown Resend delivery error',
        })
        .eq('id', row.id);
      failedCount += 1;
    }
  }

  if (options.admin) {
    await recordAdminAuditLog({
      actorId: options.admin.id,
      actorEmail: options.admin.email,
      action: 'emails.credential_dispatch',
      targetType: 'ctf_credentials',
      targetId: options.teamId ?? null,
      details: {
        mode: options.mode ?? 'all_unsent',
        sent_count: sentCount,
        failed_count: failedCount,
        skipped_already_sent: skippedAlreadySentCount,
      },
    });
  }

  return { sentCount, failedCount, skippedAlreadySentCount };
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
      row.encrypted_password as string,
      env.encryptionKeys,
      row.encryption_key_version as string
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

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: 'credentials.exported_csv',
    targetType: 'ctf_credentials',
    details: {
      reason: params.reason,
      category: params.category ?? 'all',
      record_count: csvRows.length,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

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

export interface RevealedCredentialItem {
  id: string;
  participantId: string;
  teamId: string;
  platformUsername: string;
  password: string;
}

/**
 * Decrypts generated CTF passwords in memory for step-up verified administrators.
 * Every reveal is recorded in `admin_audit_logs`.
 */
export async function revealCredentialsForAdmin(params: {
  admin: AuthenticatedAdmin;
  credentialIds?: string[];
  category?: 'internal' | 'external';
  ipAddress?: string;
  userAgent?: string;
}): Promise<RevealedCredentialItem[]> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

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
      teams!inner ( team_category )
    `
    )
    .eq('credential_status', 'credentials_generated')
    .order('generated_at', { ascending: false });

  if (params.credentialIds && params.credentialIds.length > 0) {
    query = query.in('id', params.credentialIds);
  }
  if (params.category) {
    query = query.eq('teams.team_category', params.category);
  }

  const { data: rows, error } = await query;
  if (error) {
    throw new Error(`Failed to load credentials for viewing: ${error.message}`);
  }

  const revealed: RevealedCredentialItem[] = (rows ?? []).map((row) => ({
    id: row.id as string,
    participantId: row.participant_id as string,
    teamId: row.team_id as string,
    platformUsername: row.platform_username as string,
    password: decryptPassword(
      row.encrypted_password as string,
      env.encryptionKeys,
      row.encryption_key_version as string
    ),
  }));

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: 'credentials.revealed_admin_view',
    targetType: 'ctf_credentials',
    details: {
      category: params.category ?? 'all',
      requested_ids_count: params.credentialIds?.length ?? null,
      revealed_count: revealed.length,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return revealed;
}
