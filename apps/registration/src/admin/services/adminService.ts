import ExcelJS from 'exceljs';
import type {
  AdminAuditLogRecord,
  AdminDashboardSummary,
  AdminUserRecord,
  CredentialExportAuditLog,
  CredentialStatusRecord,
  DocumentVerificationStatus,
  EmailAuditRecord,
  EmailQueueSummary,
  EventConfig,
  PaginatedResponse,
  PaymentStatus,
  PlatformProvisioningStatus,
  PublicRegistrationStats,
  RegistrationDocumentRecord,
  RegistrationHistoryRecord,
  RegistrationStatus,
  TeamCategory,
  TeamRecord,
  TimelineEventItem,
} from '../../lib/types';
import { apiUrl, getSupabaseClient } from '../../lib/supabase';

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

async function parseAdminApiResponse<T extends { error?: string }>(
  res: Response,
  fallbackError: string
): Promise<T> {
  const raw = await res.text();
  let parsed: T | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw) as T;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    if (parsed?.error) {
      throw new Error(parsed.error);
    }
    const snippet = raw.replace(/\s+/g, ' ').trim().slice(0, 140);
    throw new Error(
      snippet ? `${fallbackError} (${res.status}: ${snippet})` : `${fallbackError} (${res.status})`
    );
  }

  if (!parsed) {
    throw new Error(`${fallbackError}: invalid JSON response from backend`);
  }
  return parsed;
}

export async function getAccessToken(): Promise<string> {
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Administrator session expired. Please sign in again.');
  return token;
}

export interface DashboardSummaryResponse {
  summary: AdminDashboardSummary;
  registration_state: PublicRegistrationStats;
  outgoing_emails_enabled: boolean;
  recent_teams: TeamRecord[];
}

export interface TeamDetailResponse {
  team: TeamRecord;
  history: RegistrationHistoryRecord[];
  credentials: Array<{
    id: string;
    participant_id: string;
    platform_username: string;
    credential_status: string;
    email_delivery_status: string;
    platform_provisioning_status: string;
    email_attempts: number;
    last_email_error: string | null;
    generated_at: string;
    email_sent_at: string | null;
  }>;
  emails: EmailAuditRecord[];
}

export async function fetchAdminDashboardSummary(): Promise<DashboardSummaryResponse> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/admin/dashboard-summary'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<DashboardSummaryResponse & { error?: string }>(
    res,
    'Failed to load dashboard summary'
  );
}

export async function fetchPaginatedTeams(params: {
  category?: TeamCategory;
  registrationStatus?: RegistrationStatus;
  paymentStatus?: PaymentStatus;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<TeamRecord>> {
  const token = await getAccessToken();
  const qs = new URLSearchParams();
  if (params.category) qs.set('category', params.category);
  if (params.registrationStatus) qs.set('registrationStatus', params.registrationStatus);
  if (params.paymentStatus) qs.set('paymentStatus', params.paymentStatus);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 20));

  const res = await fetch(apiUrl(`/api/admin/teams?${qs.toString()}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<PaginatedResponse<TeamRecord> & { error?: string }>(
    res,
    'Failed to load paginated teams'
  );
}

export async function fetchTeamDetail(teamId: string): Promise<TeamDetailResponse> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl(`/api/admin/teams/${teamId}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<TeamDetailResponse & { error?: string }>(
    res,
    'Failed to load team details'
  );
}

export async function confirmTeamPayment(
  teamId: string,
  notes?: string
): Promise<{
  team_id: string;
  already_confirmed: boolean;
  payment_status: PaymentStatus;
  registration_status: RegistrationStatus;
  credentials_generated: number;
  credentials_skipped: number;
  email: {
    queued: boolean;
    alreadySent: boolean;
    sentImmediately: boolean;
    outgoingEmailsEnabled: boolean;
    error?: string;
  };
}> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl(`/api/admin/teams/${teamId}/confirm-payment`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(notes ? { notes } : {}),
  });
  return parseAdminApiResponse<{
    team_id: string;
    already_confirmed: boolean;
    payment_status: PaymentStatus;
    registration_status: RegistrationStatus;
    credentials_generated: number;
    credentials_skipped: number;
    email: {
      queued: boolean;
      alreadySent: boolean;
      sentImmediately: boolean;
      outgoingEmailsEnabled: boolean;
      error?: string;
    };
    error?: string;
  }>(res, 'Failed to confirm payment');
}

export async function fetchDocumentVaultPaginated(params: {
  page?: number;
  pageSize?: number;
  search?: string;
  documentType?: string;
  verificationStatus?: string;
}): Promise<PaginatedResponse<TeamRecord>> {
  const token = await getAccessToken();
  const qs = new URLSearchParams();
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 15));
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.documentType && params.documentType !== 'all') qs.set('documentType', params.documentType);
  if (params.verificationStatus && params.verificationStatus !== 'all') {
    qs.set('verificationStatus', params.verificationStatus);
  }
  const res = await fetch(apiUrl(`/api/admin/documents/vault?${qs.toString()}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<PaginatedResponse<TeamRecord> & { error?: string }>(
    res,
    'Failed to load document vault'
  );
}

export async function fetchAllTeamsWithDetails(category?: TeamCategory): Promise<TeamRecord[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from('teams')
    .select(
      `
      *,
      participants!participants_team_id_fkey (*),
      payments (*),
      registration_documents (*)
    `
    )
    .order('created_at', { ascending: false });
  if (category) {
    query = query.eq('team_category', category);
  }
  const { data, error } = await query;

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

export async function fetchAllDocuments(filters?: {
  teamId?: string;
  documentType?: string;
  verificationStatus?: string;
}): Promise<RegistrationDocumentRecord[]> {
  const token = await getAccessToken();
  const qs = new URLSearchParams();
  if (filters?.teamId) qs.set('teamId', filters.teamId);
  if (filters?.documentType) qs.set('documentType', filters.documentType);
  if (filters?.verificationStatus) qs.set('verificationStatus', filters.verificationStatus);

  const queryStr = qs.toString();
  const res = await fetch(apiUrl(`/api/admin/documents${queryStr ? `?${queryStr}` : ''}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseAdminApiResponse<{
    documents?: RegistrationDocumentRecord[];
    error?: string;
  }>(res, 'Failed to load documents');
  return data.documents ?? [];
}

/**
 * Retrieves a private Google Drive file securely through the authenticated backend
 * and returns a short-lived local Blob URL (never exposes Drive URLs or credentials).
 */
export async function fetchProtectedDocumentBlob(
  documentId: string,
  download = false
): Promise<{ objectUrl: string; mimeType: string; fileName: string }> {
  const token = await getAccessToken();
  const res = await fetch(
    apiUrl(`/api/admin/documents/${documentId}/content${download ? '?download=1' : ''}`),
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Failed to retrieve document (${res.status})`);
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const fileName = match?.[1] ?? `document-${documentId}`;

  return {
    objectUrl: URL.createObjectURL(blob),
    mimeType: blob.type || 'application/octet-stream',
    fileName,
  };
}

export async function downloadProtectedDocument(documentId: string): Promise<void> {
  const { objectUrl, fileName } = await fetchProtectedDocumentBlob(documentId, true);
  try {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export async function verifyDocument(params: {
  documentId: string;
  status: DocumentVerificationStatus;
  notes?: string;
}): Promise<void> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl(`/api/admin/documents/${params.documentId}/verify`), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      status: params.status,
      notes: params.notes,
    }),
  });
  await parseAdminApiResponse<{ error?: string }>(
    res,
    'Failed to update document verification status'
  );
}

export async function replaceDocument(params: {
  documentId: string;
  file: File;
  reason: string;
}): Promise<RegistrationDocumentRecord> {
  const token = await getAccessToken();
  const formData = new FormData();
  formData.append('reason', params.reason);
  formData.append('file', params.file, params.file.name);

  const res = await fetch(apiUrl(`/api/admin/documents/${params.documentId}/replace`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
  const data = await parseAdminApiResponse<{
    document?: RegistrationDocumentRecord;
    error?: string;
  }>(res, 'Failed to replace document');
  if (!data.document) {
    throw new Error(data.error || 'Failed to replace document');
  }
  return data.document;
}

export async function reviewTeamPaymentAndRegistration(params: {
  teamId: string;
  paymentStatus: PaymentStatus;
  registrationStatus: RegistrationStatus;
  notes?: string;
}): Promise<void> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl(`/api/admin/teams/${params.teamId}/review`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      paymentStatus: params.paymentStatus,
      registrationStatus: params.registrationStatus,
      notes: params.notes,
    }),
  });

  await parseAdminApiResponse<{ error?: string }>(res, 'Failed to review team registration');
}

export interface AdminDeleteResult {
  deleted: boolean;
  teamDeleted: boolean;
  trashedDriveFiles: number;
  trashedDriveFolders: number;
  driveCleanupWarning?: string;
  error?: string;
}

export async function removeTeam(teamId: string): Promise<AdminDeleteResult> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl(`/api/admin/teams/${teamId}`), {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return parseAdminApiResponse<AdminDeleteResult>(res, 'Failed to remove team');
}

export async function removeParticipant(participantId: string): Promise<AdminDeleteResult> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl(`/api/admin/participants/${participantId}`), {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return parseAdminApiResponse<AdminDeleteResult>(res, 'Failed to remove participant');
}

export async function fetchEventConfig(): Promise<EventConfig | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from('event_config').select('*').limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as EventConfig) ?? null;
}

export async function updateEventConfig(_id: string, patch: Partial<EventConfig>): Promise<EventConfig> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/admin/event-config'), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(patch),
  });
  const data = await parseAdminApiResponse<{ config?: EventConfig; error?: string }>(
    res,
    'Failed to update event configuration'
  );
  if (!data.config) {
    throw new Error(data.error || 'Failed to update event configuration');
  }
  return data.config;
}

export async function fetchAdminTimeline(): Promise<{
  events: TimelineEventItem[];
  updated_at: string | null;
}> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/admin/timeline'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<{
    events: TimelineEventItem[];
    updated_at: string | null;
    error?: string;
  }>(res, 'Failed to load timeline configuration');
}

export async function updateAdminTimeline(events: TimelineEventItem[]): Promise<{
  events: TimelineEventItem[];
  updated_at: string | null;
}> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/admin/timeline'), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ events }),
  });
  return parseAdminApiResponse<{
    events: TimelineEventItem[];
    updated_at: string | null;
    error?: string;
  }>(res, 'Failed to save timeline configuration');
}

export async function toggleRegistrationOpen(
  registrationOpen: boolean
): Promise<{ config: EventConfig; registration_state: PublicRegistrationStats }> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/admin/event-config/toggle-registration'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ registrationOpen }),
  });

  const data = await parseAdminApiResponse<{
    config?: EventConfig;
    registration_state?: PublicRegistrationStats;
    error?: string;
  }>(res, 'Failed to toggle registration status');
  if (!data.config || !data.registration_state) {
    throw new Error(data.error || 'Failed to toggle registration status');
  }
  return { config: data.config, registration_state: data.registration_state };
}

export async function toggleOutgoingEmailsEnabled(
  enabled: boolean
): Promise<{ outgoing_emails_enabled: boolean; config: EventConfig }> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/admin/event-config/toggle-outgoing-emails'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ enabled }),
  });
  return parseAdminApiResponse<{
    outgoing_emails_enabled: boolean;
    config: EventConfig;
    error?: string;
  }>(res, 'Failed to update outgoing emails setting');
}

export async function fetchCredentialStatusesPaginated(params?: {
  category?: TeamCategory;
  search?: string;
  emailStatus?: 'pending' | 'email_sent' | 'email_failed';
  provisioningStatus?: 'platform_account_pending' | 'platform_account_provisioned';
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<CredentialStatusRecord>> {
  const token = await getAccessToken();
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category);
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.emailStatus) qs.set('emailStatus', params.emailStatus);
  if (params?.provisioningStatus) qs.set('provisioningStatus', params.provisioningStatus);
  qs.set('page', String(params?.page ?? 1));
  qs.set('pageSize', String(params?.pageSize ?? 25));

  const res = await fetch(apiUrl(`/api/credentials/statuses?${qs.toString()}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<PaginatedResponse<CredentialStatusRecord> & { error?: string }>(
    res,
    'Failed to load credential statuses'
  );
}

export async function fetchCredentialStatuses(
  category?: TeamCategory
): Promise<CredentialStatusRecord[]> {
  const res = await fetchCredentialStatusesPaginated({ category, page: 1, pageSize: 100 });
  return res.items ?? [];
}

export async function triggerGenerateCredentials(teamId?: string): Promise<{
  generatedCount: number;
  skippedCount: number;
}> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/credentials/generate'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(teamId ? { teamId } : {}),
  });
  return parseAdminApiResponse<{
    generatedCount: number;
    skippedCount: number;
    error?: string;
  }>(res, 'Credential generation failed');
}

export async function triggerSendCredentialEmails(
  mode: 'pending_only' | 'retry_failed' | 'all_unsent' = 'all_unsent',
  teamId?: string,
  participantIds?: string[]
): Promise<{
  sentCount: number;
  failedCount: number;
  skippedAlreadySentCount: number;
  pausedByKillSwitch?: boolean;
}> {
  const token = await getAccessToken();
  const endpoint =
    mode === 'retry_failed' ? '/api/credentials/retry-failed' : '/api/credentials/send-emails';
  const res = await fetch(apiUrl(endpoint), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...(mode === 'retry_failed' ? {} : { mode }),
      ...(teamId ? { teamId } : {}),
      ...(participantIds && participantIds.length > 0 ? { participantIds } : {}),
    }),
  });
  return parseAdminApiResponse<{
    sentCount: number;
    failedCount: number;
    skippedAlreadySentCount: number;
    error?: string;
  }>(res, 'Failed to dispatch credential emails');
}

export async function toggleCredentialProvisioning(
  credentialIds: string[],
  status: PlatformProvisioningStatus
): Promise<{ updatedCount: number }> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/credentials/provisioning'), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ credentialIds, status }),
  });
  return parseAdminApiResponse<{ updatedCount: number; error?: string }>(
    res,
    'Failed to update provisioning status'
  );
}

export interface RevealedCredentialItem {
  id: string;
  participantId: string;
  teamId: string;
  platformUsername: string;
  password: string;
}

export async function revealAdminCredentials(params: {
  adminPassword: string;
  credentialIds?: string[];
  category?: TeamCategory;
}): Promise<RevealedCredentialItem[]> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/credentials/reveal'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = await parseAdminApiResponse<{
    credentials?: RevealedCredentialItem[];
    error?: string;
  }>(res, 'Failed to reveal participant credentials');
  return data.credentials ?? [];
}

export async function downloadAuthorizedCredentialsCsv(params: {
  reason: string;
  adminPassword: string;
  category?: TeamCategory;
}): Promise<void> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/credentials/export-csv'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      confirmExport: true,
      reason: params.reason,
      adminPassword: params.adminPassword,
      ...(params.category ? { category: params.category } : {}),
    }),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Export failed with status ${res.status}`);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cyra-ctf-1.0-credentials-${params.category ?? 'all'}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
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

export async function fetchAdminAuditLogs(page = 1, pageSize = 25): Promise<{
  logs: AdminAuditLogRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const token = await getAccessToken();
  const res = await fetch(
    apiUrl(`/api/admin/audit-logs?page=${page}&pageSize=${pageSize}`),
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = await parseAdminApiResponse<{
    logs?: AdminAuditLogRecord[];
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
    error?: string;
  }>(res, 'Failed to fetch admin audit logs');
  return {
    logs: data.logs ?? [],
    total: data.total ?? 0,
    page: data.page ?? page,
    pageSize: data.pageSize ?? pageSize,
    totalPages: data.totalPages ?? 1,
  };
}

export async function fetchEmailQueueAuditPaginated(params: {
  page?: number;
  pageSize?: number;
  status?: 'all' | 'queued' | 'processing' | 'sent' | 'failed';
  emailType?: 'all' | 'registration_acknowledgement' | 'ctf_credentials';
}): Promise<PaginatedResponse<EmailAuditRecord>> {
  const token = await getAccessToken();
  const qs = new URLSearchParams();
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 25));
  if (params.status) qs.set('status', params.status);
  if (params.emailType) qs.set('emailType', params.emailType);
  const res = await fetch(apiUrl(`/api/emails/audit?${qs.toString()}`), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<PaginatedResponse<EmailAuditRecord> & { error?: string }>(
    res,
    'Failed to load email delivery audit history'
  );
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

export async function setAdminUserActive(adminId: string, isActive: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from('admin_users')
    .update({ is_active: isActive })
    .eq('id', adminId);
  if (error) throw new Error(error.message);
}

export async function checkBackendHealth(): Promise<{
  ok: boolean;
  service: string;
  database?: string;
  storage?: string;
  keyVersion?: string;
  emailDailyLimit?: number;
}> {
  const res = await fetch(apiUrl('/api/health'));
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return (await res.json()) as {
    ok: boolean;
    service: string;
    database?: string;
    storage?: string;
    keyVersion?: string;
    emailDailyLimit?: number;
  };
}

export async function fetchEmailQueueStats(): Promise<EmailQueueSummary> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/emails/queue-stats'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<EmailQueueSummary & { error?: string }>(
    res,
    'Failed to fetch email queue stats'
  );
}

export async function triggerProcessEmailQueue(batchSize = 25): Promise<{
  claimedCount: number;
  sentCount: number;
  failedCount: number;
  requeuedCount: number;
  summary: EmailQueueSummary;
}> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/emails/process-queue'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ batchSize }),
  });
  return parseAdminApiResponse<{
    claimedCount: number;
    sentCount: number;
    failedCount: number;
    requeuedCount: number;
    summary: EmailQueueSummary;
    error?: string;
  }>(res, 'Failed to process email queue');
}

export async function triggerRequeueFailedEmails(): Promise<{ requeuedCount: number }> {
  const token = await getAccessToken();
  const res = await fetch(apiUrl('/api/emails/requeue-failed'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseAdminApiResponse<{ requeuedCount: number; error?: string }>(
    res,
    'Failed to requeue failed emails'
  );
}

/**
 * Non-sensitive registration CSV export (excludes credentials & private storage tokens).
 */
export function exportRegistrationsToCsv(teams: TeamRecord[], filenamePrefix = 'cyra-ctf-registrations') {
  const headers = [
    'Registration Ref',
    'Team Name',
    'Category',
    'College',
    'Participant Order',
    'Full Name',
    'CTF Username',
    'Role',
    'Email',
    'Phone',
    'Transaction ID',
    'Fee INR',
    'Upload Status',
    'Payment Status',
    'Registration Status',
    'Created At',
  ];

  const rows: string[][] = [];
  for (const t of teams) {
    for (const p of t.participants ?? []) {
      rows.push([
        t.registration_reference,
        t.team_name,
        t.team_category,
        p.college_name,
        String(p.participant_order),
        p.full_name,
        p.ctf_username,
        p.is_leader ? 'Leader' : 'Member',
        p.email,
        p.phone_number,
        t.transaction_id,
        String(t.expected_amount_inr),
        t.upload_status ?? 'submitted',
        t.payment_status,
        t.registration_status,
        t.created_at,
      ]);
    }
  }

  const csvContent = [headers, ...rows]
    .map((cols) => cols.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportRegistrationsToExcel(teams: TeamRecord[]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Registrations');

  sheet.columns = [
    { header: 'Registration Ref', key: 'ref', width: 18 },
    { header: 'Team Name', key: 'team_name', width: 22 },
    { header: 'Category', key: 'category', width: 12 },
    { header: 'College', key: 'college', width: 32 },
    { header: 'Full Name', key: 'full_name', width: 24 },
    { header: 'CTF Username', key: 'username', width: 18 },
    { header: 'Role', key: 'role', width: 10 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'Transaction ID', key: 'tx', width: 20 },
    { header: 'Team Fee INR', key: 'fee', width: 14 },
    { header: 'Upload Status', key: 'upload_status', width: 16 },
    { header: 'Payment Status', key: 'payment_status', width: 20 },
    { header: 'Registration Status', key: 'reg_status', width: 20 },
  ];

  for (const t of teams) {
    for (const p of t.participants ?? []) {
      sheet.addRow({
        ref: t.registration_reference,
        team_name: t.team_name,
        category: t.team_category,
        college: p.college_name,
        full_name: p.full_name,
        username: p.ctf_username,
        role: p.is_leader ? 'Leader' : 'Member',
        email: p.email,
        phone: p.phone_number,
        tx: t.transaction_id,
        fee: t.expected_amount_inr,
        upload_status: t.upload_status ?? 'submitted',
        payment_status: t.payment_status,
        reg_status: t.registration_status,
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
  a.download = `cyra-ctf-1.0-registrations-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
