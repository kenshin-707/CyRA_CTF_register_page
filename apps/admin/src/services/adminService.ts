import ExcelJS from 'exceljs';
import type {
  AdminUserRecord,
  CredentialExportAuditLog,
  CredentialStatusRecord,
  EventConfig,
  InternalAwardRecord,
  PaymentStatus,
  PlatformProvisioningStatus,
  RegistrationHistoryRecord,
  RegistrationStatus,
  TeamCategory,
  TeamRecord,
} from '../../../../shared/types';
import { CREDENTIAL_SERVICE_URL, getSupabaseClient } from '../lib/supabase';

export async function signInAdmin(email: string, password: string): Promise<AdminUserRecord> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error(error?.message || 'Invalid administrator credentials');
  }

  const adminProfile = await getCurrentAdminProfile();
  if (!adminProfile) {
    await supabase.auth.signOut();
    throw new Error('Access denied: this account does not have an active administrator role.');
  }
  return adminProfile;
}

export async function signOutAdmin(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}

export async function getCurrentAdminProfile(): Promise<AdminUserRecord | null> {
  const supabase = getSupabaseClient();
  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes.user) return null;

  const { data, error } = await supabase
    .from('admin_users')
    .select('id, email, full_name, role, is_active, created_at')
    .eq('id', userRes.user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (error || !data) return null;
  return data as AdminUserRecord;
}

export async function getAccessToken(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Administrator session expired. Please sign in again.');
  return token;
}

export async function fetchAllTeamsWithDetails(): Promise<TeamRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('teams')
    .select(
      `
      *,
      participants (*),
      payments (*)
    `
    )
    .order('created_at', { ascending: false });

  if (error) throw new Error(`Failed to fetch teams: ${error.message}`);
  return (data ?? []) as TeamRecord[];
}

export async function fetchRegistrationHistory(teamId: string): Promise<RegistrationHistoryRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('registration_history')
    .select('*')
    .eq('team_id', teamId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(`Failed to fetch history: ${error.message}`);
  return (data ?? []) as RegistrationHistoryRecord[];
}

export async function getSignedDocumentUrl(
  bucket: 'college-ids' | 'payment-screenshots',
  path: string
): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 300);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to generate signed URL');
  }
  return data.signedUrl;
}

export async function reviewTeamPaymentAndRegistration(params: {
  teamId: string;
  paymentStatus: PaymentStatus;
  registrationStatus: RegistrationStatus;
  notes?: string;
}): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('admin_review_team', {
    p_team_id: params.teamId,
    p_payment_status: params.paymentStatus,
    p_registration_status: params.registrationStatus,
    p_notes: params.notes ?? null,
  });

  if (error) throw new Error(error.message);
}

export async function fetchInternalAwards(): Promise<InternalAwardRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('internal_awards')
    .select('*')
    .order('rank_position', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as InternalAwardRecord[];
}

export async function createInternalAward(input: {
  award_title: string;
  award_description?: string;
  rank_position?: number | null;
  prize_details?: string;
  team_id?: string | null;
}): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('internal_awards').insert({
    award_title: input.award_title,
    award_description: input.award_description || null,
    rank_position: input.rank_position ?? null,
    prize_details: input.prize_details || null,
    team_id: input.team_id || null,
  });
  if (error) throw new Error(error.message);
}

export async function fetchEventConfig(): Promise<EventConfig | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from('event_config').select('*').limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as EventConfig | null) ?? null;
}

export async function updateEventConfig(
  id: string,
  patch: Partial<
    Pick<
      EventConfig,
      | 'registration_open'
      | 'registration_closes_at'
      | 'qualifiers_start_at'
      | 'qualifiers_end_at'
      | 'finals_start_at'
      | 'finals_end_at'
      | 'award_ceremony_start_at'
      | 'award_ceremony_end_at'
      | 'award_venue'
      | 'payment_qr_path'
      | 'payment_upi_id'
      | 'payment_instructions'
      | 'ctf_platform_url'
    >
  >
): Promise<EventConfig> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('event_config')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as EventConfig;
}

export async function fetchExportAuditLogs(): Promise<CredentialExportAuditLog[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('credential_export_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as CredentialExportAuditLog[];
}

export async function fetchAdminUsers(): Promise<AdminUserRecord[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('admin_users')
    .select('id, email, full_name, role, is_active, created_at')
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminUserRecord[];
}

export async function setAdminUserActive(userId: string, isActive: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('admin_users')
    .update({ is_active: isActive })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

// ============================================================================
// Shared Credential Service API Calls (Never exposes keys to browser)
// ============================================================================

async function callCredentialService<T>(path: string, options?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(`${CREDENTIAL_SERVICE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Credential service error (HTTP ${res.status})`);
  }

  return (await res.json()) as T;
}

export async function checkCredentialServiceHealth(): Promise<{ status: string; keyVersion?: string }> {
  const res = await fetch(`${CREDENTIAL_SERVICE_URL}/health`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { status: string; keyVersion?: string };
}

export async function fetchCredentialStatuses(category?: TeamCategory): Promise<CredentialStatusRecord[]> {
  const qs = category ? `?category=${category}` : '';
  const data = await callCredentialService<{ credentials: CredentialStatusRecord[] }>(
    `/api/credentials/statuses${qs}`
  );
  return data.credentials;
}

export async function triggerGenerateCredentials(teamId?: string) {
  return callCredentialService<{ generatedCount: number; skippedCount: number }>(
    '/api/credentials/generate',
    {
      method: 'POST',
      body: JSON.stringify(teamId ? { teamId } : {}),
    }
  );
}

export async function triggerSendCredentialEmails(mode: 'all_unsent' | 'retry_failed', teamId?: string) {
  return callCredentialService<{
    sentCount: number;
    failedCount: number;
    skippedAlreadySentCount: number;
  }>(mode === 'retry_failed' ? '/api/credentials/retry-failed' : '/api/credentials/send-emails', {
    method: 'POST',
    body: JSON.stringify({ mode, ...(teamId ? { teamId } : {}) }),
  });
}

export async function toggleCredentialProvisioning(
  credentialIds: string[],
  status: PlatformProvisioningStatus
) {
  return callCredentialService<{ updatedCount: number }>('/api/credentials/provisioning', {
    method: 'PATCH',
    body: JSON.stringify({ credentialIds, status }),
  });
}

export async function downloadAuthorizedCredentialsCsv(params: {
  reason: string;
  adminPassword: string;
  category?: TeamCategory;
}): Promise<void> {
  const token = await getAccessToken();
  const res = await fetch(`${CREDENTIAL_SERVICE_URL}/api/credentials/export-csv`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      confirmExport: true,
      reason: params.reason,
      adminPassword: params.adminPassword,
      ...(params.category ? { category: params.category } : {}),
    }),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Credential export failed (HTTP ${res.status})`);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cyra-ctf-1.0-credentials-${params.category ?? 'all'}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ============================================================================
// General Registration Exports (Strictly WITHOUT Passwords)
// ============================================================================

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function exportRegistrationsToCsv(teams: TeamRecord[], filenamePrefix = 'cyra-ctf-registrations') {
  const headers = [
    'Registration Reference',
    'Team Name',
    'Category',
    'College',
    'Team Size',
    'Expected Fee (INR)',
    'Transaction ID',
    'Payment Status',
    'Registration Status',
    'Participant Name',
    'CTF Username',
    'Email',
    'Phone',
    'Leader',
    'Submitted At',
  ];

  const rows: string[][] = [];
  for (const team of teams) {
    const members = team.participants && team.participants.length > 0 ? team.participants : [null];
    for (const p of members) {
      rows.push([
        team.registration_reference,
        team.team_name,
        team.team_category,
        p?.college_name ?? team.college_name,
        String(team.team_size),
        String(team.expected_amount_inr),
        team.transaction_id,
        team.payment_status,
        team.registration_status,
        p?.full_name ?? team.leader_name,
        p?.ctf_username ?? '',
        p?.email ?? team.leader_email,
        p?.phone_number ?? team.leader_phone,
        p?.is_leader ? 'Yes' : 'No',
        team.created_at,
      ]);
    }
  }

  const csvContent = [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportRegistrationsToExcel(
  teams: TeamRecord[],
  filenamePrefix = 'cyra-ctf-registrations'
) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Registrations');

  sheet.columns = [
    { header: 'Registration Reference', key: 'ref', width: 22 },
    { header: 'Team Name', key: 'team_name', width: 22 },
    { header: 'Category', key: 'category', width: 12 },
    { header: 'College', key: 'college', width: 32 },
    { header: 'Team Size', key: 'size', width: 12 },
    { header: 'Fee (INR)', key: 'fee', width: 12 },
    { header: 'Transaction ID', key: 'tx', width: 22 },
    { header: 'Payment Status', key: 'pay_status', width: 20 },
    { header: 'Registration Status', key: 'reg_status', width: 20 },
    { header: 'Participant Name', key: 'participant', width: 24 },
    { header: 'CTF Username', key: 'username', width: 18 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'Leader', key: 'leader', width: 10 },
  ];

  for (const team of teams) {
    const members = team.participants && team.participants.length > 0 ? team.participants : [null];
    for (const p of members) {
      sheet.addRow({
        ref: team.registration_reference,
        team_name: team.team_name,
        category: team.team_category,
        college: p?.college_name ?? team.college_name,
        size: team.team_size,
        fee: team.expected_amount_inr,
        tx: team.transaction_id,
        pay_status: team.payment_status,
        reg_status: team.registration_status,
        participant: p?.full_name ?? team.leader_name,
        username: p?.ctf_username ?? '',
        email: p?.email ?? team.leader_email,
        phone: p?.phone_number ?? team.leader_phone,
        leader: p?.is_leader ? 'Yes' : 'No',
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
