import { stringify } from 'csv-stringify/sync';
import { getEnv } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import type { AuthenticatedAdmin } from '../security/auth.js';
import { decryptPassword } from '../security/crypto.js';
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

export async function listCredentialStatusesSafe(params?: {
  category?: 'internal' | 'external';
  search?: string;
  emailStatus?: 'pending' | 'email_sent' | 'email_failed';
  provisioningStatus?: 'platform_account_pending' | 'platform_account_provisioned';
  page?: number;
  pageSize?: number;
}) {
  const supabase = getSupabaseAdmin();
  const page = Math.max(1, params?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 50));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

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
    `,
      { count: 'exact' }
    )
    .order('generated_at', { ascending: false })
    .range(from, to);

  if (params?.category) {
    query = query.eq('teams.team_category', params.category);
  }
  if (params?.emailStatus) {
    query = query.eq('email_delivery_status', params.emailStatus);
  }
  if (params?.provisioningStatus) {
    query = query.eq('platform_provisioning_status', params.provisioningStatus);
  }
  if (params?.search?.trim()) {
    const safe = params.search.trim().replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (safe) {
      query = query.ilike('platform_username', `%${safe}%`);
    }
  }

  const { data, error, count } = await query;
  if (error) throw new Error(`Failed to list credential statuses: ${error.message}`);
  const total = count ?? (data?.length ?? 0);
  return {
    items: data ?? [],
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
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

  const rows = [];
  for (;;) {
    let query = supabase
      .from('ctf_credentials')
      .select(
        `
        id,
        team_id,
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
      .order('generated_at', { ascending: true }).order('id');

    if (params.category) {
      query = query.eq('teams.team_category', params.category);
    }

    const { data, error } = await query.range(rows.length, rows.length+499);
    if (error) throw new Error(`Failed to load credentials for export: ${error.message}`);

    if (!data?.length) break;
    rows.push(...data);
  }

  const teamIds = Array.from(new Set(rows.map((r) => String(r.team_id))));
  const teamPasswordByTeamId = new Map<string, string>();
  if (teamIds.length > 0) {
    const { data: teamCreds, error: teamCredErr } = await supabase
      .from('team_credentials')
      .select('team_id, encrypted_password, encryption_key_version')
      .in('team_id', teamIds);
    if (teamCredErr) {
      const code = (teamCredErr as { code?: string }).code;
      if (code !== '42P01' && code !== 'PGRST205') {
        throw new Error(`Failed to load team credentials for export: ${teamCredErr.message}`);
      }
    } else {
      for (const tc of teamCreds ?? []) {
        teamPasswordByTeamId.set(
          tc.team_id as string,
          decryptPassword(
            tc.encrypted_password as string,
            env.encryptionKeys,
            tc.encryption_key_version as string
          )
        );
      }
    }
  }

  const csvRows = rows.map((row) => {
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
      team_password: teamPasswordByTeamId.get(String(row.team_id)) ?? '',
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
      { key: 'team_password', header: 'Team Password' },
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

export interface RevealedTeamCredentialItem {
  id: string;
  teamId: string;
  teamName: string;
  password: string;
}

/**
 * Decrypts generated CTF participant passwords and original team passwords in memory
 * for step-up verified administrators. Never regenerates credentials.
 * Every reveal is recorded in `admin_audit_logs`.
 */
export async function revealCredentialsForAdmin(params: {
  admin: AuthenticatedAdmin;
  credentialIds?: string[];
  teamIds?: string[];
  category?: 'internal' | 'external';
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ credentials: RevealedCredentialItem[]; teamCredentials: RevealedTeamCredentialItem[] }> {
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
  if (params.teamIds && params.teamIds.length > 0) {
    query = query.in('team_id', params.teamIds);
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

  const targetTeamIds = Array.from(
    new Set([
      ...(params.teamIds ?? []),
      ...revealed.map((r) => r.teamId),
    ])
  );
  const teamCredentials: RevealedTeamCredentialItem[] = [];
  if (targetTeamIds.length > 0) {
    const { data: teamRows, error: teamErr } = await supabase
      .from('team_credentials')
      .select('id, team_id, team_name, encrypted_password, encryption_key_version')
      .in('team_id', targetTeamIds);
    if (teamErr) {
      const code = (teamErr as { code?: string }).code;
      if (code !== '42P01' && code !== 'PGRST205') {
        throw new Error(`Failed to load team credentials for viewing: ${teamErr.message}`);
      }
    } else {
      for (const tc of teamRows ?? []) {
        teamCredentials.push({
          id: tc.id as string,
          teamId: tc.team_id as string,
          teamName: tc.team_name as string,
          password: decryptPassword(
            tc.encrypted_password as string,
            env.encryptionKeys,
            tc.encryption_key_version as string
          ),
        });
      }
    }
  }

  await recordAdminAuditLog({
    actorId: params.admin.id,
    actorEmail: params.admin.email,
    action: 'credentials.revealed_admin_view',
    targetType: 'ctf_credentials',
    details: {
      category: params.category ?? 'all',
      requested_ids_count: params.credentialIds?.length ?? null,
      revealed_count: revealed.length,
      revealed_team_count: teamCredentials.length,
      credential_ids: revealed.map((r) => r.id),
      team_ids: teamCredentials.map((t) => t.teamId),
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return { credentials: revealed, teamCredentials };
}
