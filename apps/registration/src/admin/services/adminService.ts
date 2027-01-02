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
import { adminFetch, adminData } from './adminHttp';
export { getCurrentAdminProfile, signInAdmin, signOutAdmin } from './adminHttp';

async function parseAdminApiResponse<T extends { error?: string }>(
  res: Response,
  fallbackError: string,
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
      snippet ? `${fallbackError} (${res.status}: ${snippet})` : `${fallbackError} (${res.status})`,
    );
  }

  if (!parsed) {
    throw new Error(`${fallbackError}: invalid JSON response from backend`);
  }
  return parsed;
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
  const res = await adminFetch('/api/admin/dashboard-summary');
  return parseAdminApiResponse<DashboardSummaryResponse & { error?: string }>(
    res,
    'Failed to load dashboard summary',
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
  const qs = new URLSearchParams();
  if (params.category) qs.set('category', params.category);
  if (params.registrationStatus) qs.set('registrationStatus', params.registrationStatus);
  if (params.paymentStatus) qs.set('paymentStatus', params.paymentStatus);
  if (params.search?.trim()) qs.set('search', params.search.trim());
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 20));

  const res = await adminFetch(`/api/admin/teams?${qs.toString()}`);
  return parseAdminApiResponse<PaginatedResponse<TeamRecord> & { error?: string }>(
    res,
    'Failed to load paginated teams',
  );
}

export async function fetchTeamDetail(teamId: string): Promise<TeamDetailResponse> {
  const res = await adminFetch(`/api/admin/teams/${teamId}`);
  return parseAdminApiResponse<TeamDetailResponse & { error?: string }>(
    res,
    'Failed to load team details',
  );
}

export async function confirmTeamPayment(
  teamId: string,
  notes?: string,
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
  const res = await adminFetch(`/api/admin/teams/${teamId}/confirm-payment`, {
    method: 'POST',
    headers: {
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
  const qs = new URLSearchParams();
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 15));
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.documentType && params.documentType !== 'all')
    qs.set('documentType', params.documentType);
  if (params.verificationStatus && params.verificationStatus !== 'all') {
    qs.set('verificationStatus', params.verificationStatus);
  }
  const res = await adminFetch(`/api/admin/documents/vault?${qs.toString()}`);
  return parseAdminApiResponse<PaginatedResponse<TeamRecord> & { error?: string }>(
    res,
    'Failed to load document vault',
  );
}

export async function fetchAllTeamsWithDetails(category?: TeamCategory): Promise<TeamRecord[]> {
  return (await adminData<{ teams: TeamRecord[] }>('/api/admin/teams/export', { category })).teams;
}
export async function fetchRegistrationHistory(teamId: string) {
  return (await fetchTeamDetail(teamId)).history;
}

export async function fetchAllDocuments(filters?: {
  teamId?: string;
  documentType?: string;
  verificationStatus?: string;
}): Promise<RegistrationDocumentRecord[]> {
  const qs = new URLSearchParams();
  if (filters?.teamId) qs.set('teamId', filters.teamId);
  if (filters?.documentType) qs.set('documentType', filters.documentType);
  if (filters?.verificationStatus) qs.set('verificationStatus', filters.verificationStatus);

  const queryStr = qs.toString();
  const res = await adminFetch(`/api/admin/documents${queryStr ? `?${queryStr}` : ''}`);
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
  download = false,
): Promise<{ objectUrl: string; mimeType: string; fileName: string }> {
  const res = await adminFetch(
    `/api/admin/documents/${documentId}/content${download ? '?download=1' : ''}`,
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
  const res = await adminFetch(`/api/admin/documents/${params.documentId}/verify`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      status: params.status,
      notes: params.notes,
    }),
  });
  await parseAdminApiResponse<{ error?: string }>(
    res,
    'Failed to update document verification status',
  );
}

export async function replaceDocument(params: {
  documentId: string;
  file: File;
  reason: string;
}): Promise<RegistrationDocumentRecord> {
  const formData = new FormData();
  formData.append('reason', params.reason);
  formData.append('file', params.file, params.file.name);

  const res = await adminFetch(`/api/admin/documents/${params.documentId}/replace`, {
    method: 'POST',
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
  const res = await adminFetch(`/api/admin/teams/${params.teamId}/review`, {
    method: 'POST',
    headers: {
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
  const res = await adminFetch(`/api/admin/teams/${teamId}`, {
    method: 'DELETE',
  });
  return parseAdminApiResponse<AdminDeleteResult>(res, 'Failed to remove team');
}

export async function removeParticipant(participantId: string): Promise<AdminDeleteResult> {
  const res = await adminFetch(`/api/admin/participants/${participantId}`, {
    method: 'DELETE',
  });
  return parseAdminApiResponse<AdminDeleteResult>(res, 'Failed to remove participant');
}

export async function fetchEventConfig(): Promise<EventConfig | null> {
  return (await adminData<{ config: EventConfig }>('/api/admin/event-config')).config;
}

export async function updateEventConfig(
  _id: string,
  patch: Partial<EventConfig>,
): Promise<EventConfig> {
  const res = await adminFetch('/api/admin/event-config', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(patch),
  });
  const data = await parseAdminApiResponse<{ config?: EventConfig; error?: string }>(
    res,
    'Failed to update event configuration',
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
  const res = await adminFetch('/api/admin/timeline');
  return parseAdminApiResponse<{
    events: TimelineEventItem[];
    updated_at: string | null;
    error?: string;
  }>(res, 'Failed to load timeline configuration');
}

export async function updateAdminTimeline(events: TimelineEventItem[]): Promise<{
  revision?: number;
  events: TimelineEventItem[];
  updated_at: string | null;
}> {
  const res = await adminFetch('/api/admin/timeline', {
    method: 'PATCH',
    headers: {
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
  registrationOpen: boolean,
): Promise<{ config: EventConfig; registration_state: PublicRegistrationStats }> {
  const res = await adminFetch('/api/admin/event-config', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ registration_open: registrationOpen }),
  });
  return parseAdminApiResponse<{
    config: EventConfig;
    registration_state: PublicRegistrationStats;
    error?: string;
  }>(res, 'Failed to update registration availability');
}

export async function toggleOutgoingEmailsEnabled(enabled:boolean) {
  return adminData<{outgoing_emails_enabled:boolean}>('/api/emails/switch',{enabled});
}
export function inspectConfirmation(id:string){
 return adminData<{confirmed:boolean}>('/api/emails/inspect',{id});
}

export async function fetchCredentialStatusesPaginated(params?: {
  category?: TeamCategory;
  search?: string;
  emailStatus?: 'pending' | 'email_sent' | 'email_failed';
  provisioningStatus?: 'platform_account_pending' | 'platform_account_provisioned';
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<CredentialStatusRecord>> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category);
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.emailStatus) qs.set('emailStatus', params.emailStatus);
  if (params?.provisioningStatus) qs.set('provisioningStatus', params.provisioningStatus);
  qs.set('page', String(params?.page ?? 1));
  qs.set('pageSize', String(params?.pageSize ?? 25));

  const res = await adminFetch(`/api/credentials/statuses?${qs.toString()}`);
  return parseAdminApiResponse<PaginatedResponse<CredentialStatusRecord> & { error?: string }>(
    res,
    'Failed to load credential statuses',
  );
}

export async function fetchCredentialStatuses(
  category?: TeamCategory,
): Promise<CredentialStatusRecord[]> {
  const res = await fetchCredentialStatusesPaginated({ category, page: 1, pageSize: 100 });
  return res.items ?? [];
}

export async function triggerGenerateCredentials(_teamId?: string): Promise<{
  generatedCount: number;
  skippedCount: number;
}> {
  throw Error('This action is unavailable in the closed release.');
}

export async function triggerSendCredentialEmails(
  _mode: 'pending_only' | 'retry_failed' | 'all_unsent' = 'all_unsent',
  _teamId?: string,
  _participantIds?: string[],
): Promise<{
  sentCount: number;
  failedCount: number;
  skippedAlreadySentCount: number;
  pausedByKillSwitch?: boolean;
}> {
  throw Error('This action is unavailable in the closed release.');
}

export async function toggleCredentialProvisioning(
  credentialIds: string[],
  status: PlatformProvisioningStatus,
): Promise<{ updatedCount: number }> {
  const res = await adminFetch('/api/credentials/provisioning', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ credentialIds, status }),
  });
  return parseAdminApiResponse<{ updatedCount: number; error?: string }>(
    res,
    'Failed to update provisioning status',
  );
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

export async function revealAdminCredentials(params: {
  adminPassword: string;
  credentialIds?: string[];
  teamIds?: string[];
  category?: TeamCategory;
}): Promise<{ credentials: RevealedCredentialItem[]; teamCredentials: RevealedTeamCredentialItem[] }> {
  const res = await adminFetch('/api/credentials/reveal', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = await parseAdminApiResponse<{
    credentials?: RevealedCredentialItem[];
    teamCredentials?: RevealedTeamCredentialItem[];
    error?: string;
  }>(res, 'Failed to reveal credentials');
  return {
    credentials: data.credentials ?? [],
    teamCredentials: data.teamCredentials ?? [],
  };
}

export async function downloadAuthorizedCredentialsCsv(params: {
  reason: string;
  adminPassword: string;
  category?: TeamCategory;
}): Promise<void> {
  const res = await adminFetch('/api/credentials/export-csv', {
    method: 'POST',
    headers: {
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
  return (await adminData<{ logs: CredentialExportAuditLog[] }>('/api/credentials/export-audit'))
    .logs;
}

export async function fetchAdminAuditLogs(
  page = 1,
  pageSize = 25,
): Promise<{
  logs: AdminAuditLogRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  const res = await adminFetch(`/api/admin/audit-logs?page=${page}&pageSize=${pageSize}`);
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
  status?: 'all' | 'queued' | 'processing' | 'sent' | 'failed' | 'uncertain' | 'deferred';
  emailType?: 'all' | 'registration_acknowledgement' | 'ctf_credentials';
}): Promise<PaginatedResponse<EmailAuditRecord>> {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 25));
  if (params.status) qs.set('status', params.status);
  if (params.emailType) qs.set('emailType', params.emailType);
  const res = await adminFetch(`/api/emails/audit?${qs.toString()}`);
  return parseAdminApiResponse<PaginatedResponse<EmailAuditRecord> & { error?: string }>(
    res,
    'Failed to load email delivery audit history',
  );
}

export async function fetchAdminUsers(): Promise<AdminUserRecord[]> {
  return (await adminData<{ users: AdminUserRecord[] }>('/api/admin/users')).users;
}
export async function setAdminUserActive(id: string, active: boolean) {
  await adminData('/api/admin/users/' + encodeURIComponent(id) + '/active', { active }, 'PATCH');
}

export async function checkBackendHealth(): Promise<{
  ok: boolean;
  service: string;
  database?: string;
  storage?: string;
  keyVersion?: string;
  emailDailyLimit?: number;
}> {
  const res = await adminFetch('/api/health');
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
  const res = await adminFetch('/api/emails/queue-stats');
  return parseAdminApiResponse<EmailQueueSummary & { error?: string }>(
    res,
    'Failed to fetch email queue stats',
  );
}

export function triggerProcessEmailQueue(){
  return adminData<{sentCount:number; failedCount:number; requeuedCount:number; deferredCount:number;
    uncertainCount:number; pausedByKillSwitch:boolean; summary:EmailQueueSummary}>('/api/emails/run',{});
}
export function triggerRequeueFailedEmails(){
 return adminData<{requeuedCount:number}>('/api/emails/retry',{});
}

/**
 * Non-sensitive registration CSV export (excludes credentials & private storage tokens).
 */
export function exportRegistrationsToCsv(
  teams: TeamRecord[],
  filenamePrefix = 'cyra-ctf-registrations',
) {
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
    .map((cols) =>
      cols
        .map(
          (v) =>
            `"${String(v ?? '')
              .replace(/^(?=\s*[=+@-])/, "'")
              .replaceAll('"', '""')}"`,
        )
        .join(','),
    )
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
  const { default: ExcelJS } = await import('exceljs');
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
