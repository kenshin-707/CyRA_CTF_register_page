import {freshSchema} from '../config/schema.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { getCentralizedRegistrationStatus, registrationStatusFor } from './registrationService.js';

export async function getAdminDashboardSummaryData() {
  const supabase = getSupabaseAdmin();

  const [rpcRes, centralState, recentRes, emailConfigRes] = await Promise.all([
    supabase.rpc('get_admin_dashboard_summary'),
    freshSchema() ? null : getCentralizedRegistrationStatus(),
    supabase
      .from('teams')
      .select(
        'id, registration_reference, team_name, team_category, team_size, college_name, leader_name, leader_email, expected_amount_inr, payment_status, registration_status, upload_status, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(6),
    supabase.from('event_config').select('*').limit(1).maybeSingle(),
  ]);

  let summary = rpcRes.data as Record<string, number> | null;
  if(freshSchema() && (rpcRes.error || !summary || !emailConfigRes.data || emailConfigRes.error))
    throw new Error('Dashboard schedule or statistics unavailable');
  if (rpcRes.error || !summary) {
    // Graceful fallback if migration 0012 RPC is not yet installed
    const [{ data: teamRows }, { data: credRows }] = await Promise.all([
      supabase
        .from('teams')
        .select('team_category, team_size, expected_amount_inr, payment_status, registration_status, upload_status'),
      supabase
        .from('ctf_credentials')
        .select('credential_status, email_delivery_status, platform_provisioning_status'),
    ]);
    const tRows = teamRows ?? [];
    const cRows = credRows ?? [];
    summary = {
      total_teams: tRows.length,
      active_teams: tRows.filter(
        (t) =>
          t.registration_status !== 'rejected' &&
          ['submitted', 'payment_pending', 'payment_verified'].includes(String(t.upload_status))
      ).length,
      total_participants: tRows
        .filter(
          (t) =>
            t.registration_status !== 'rejected' &&
            ['submitted', 'payment_pending', 'payment_verified'].includes(String(t.upload_status))
        )
        .reduce((s, t) => s + Number(t.team_size ?? 0), 0),
      all_participants: tRows.reduce((s, t) => s + Number(t.team_size ?? 0), 0),
      internal_teams: tRows.filter((t) => t.team_category === 'internal').length,
      external_teams: tRows.filter((t) => t.team_category === 'external').length,
      pending_payments: tRows.filter((t) => t.payment_status === 'pending_verification').length,
      approved_registrations: tRows.filter((t) => t.registration_status === 'approved').length,
      rejected_registrations: tRows.filter((t) => t.registration_status === 'rejected').length,
      failed_uploads: tRows.filter((t) => t.upload_status === 'upload_failed').length,
      verified_revenue_inr: tRows
        .filter((t) => t.payment_status === 'approved')
        .reduce((s, t) => s + Number(t.expected_amount_inr ?? 0), 0),
      credentials_generated: cRows.filter((c) => c.credential_status === 'credentials_generated').length,
      emails_sent: cRows.filter((c) => c.email_delivery_status === 'email_sent').length,
      emails_failed: cRows.filter((c) => c.email_delivery_status === 'email_failed').length,
      emails_pending: cRows.filter((c) => c.email_delivery_status === 'pending').length,
      platform_provisioned: cRows.filter(
        (c) => c.platform_provisioning_status === 'platform_account_provisioned'
      ).length,
    };
  }

  const cfgRow = emailConfigRes.data as { outgoing_emails_enabled?: boolean } | null;

  return {
    summary,
    registration_state: centralState ?? registrationStatusFor(emailConfigRes.data,Number(summary.total_teams),Number(summary.total_participants)),
    outgoing_emails_enabled: cfgRow?.outgoing_emails_enabled === true,
    recent_teams: recentRes.data ?? [],
  };
}

export async function listTeamsPaginatedForAdmin(params: {
  category?: 'internal' | 'external';
  registrationStatus?: 'pending_verification' | 'approved' | 'rejected';
  paymentStatus?: 'pending_verification' | 'approved' | 'rejected';
  search?: string;
  page: number;
  pageSize: number;
}) {
  const supabase = getSupabaseAdmin();
  const page = Math.max(1, params.page);
  const pageSize = Math.min(100, Math.max(1, params.pageSize));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('teams')
    .select(
      '*',
      { count: 'exact' }
    )
    .order('created_at', { ascending: false })
    .range(from, to);

  if (params.category) {
    query = query.eq('team_category', params.category);
  }
  if (params.registrationStatus) {
    query = query.eq('registration_status', params.registrationStatus);
  }
  if (params.paymentStatus) {
    query = query.eq('payment_status', params.paymentStatus);
  }
  if (params.search?.trim()) {
    const safe = params.search.trim().replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (safe) {
      query = query.or(
        `team_name.ilike.%${safe}%,leader_name.ilike.%${safe}%,leader_email.ilike.%${safe}%,registration_reference.ilike.%${safe}%,transaction_id.ilike.%${safe}%,college_name.ilike.%${safe}%`
      );
    }
  }

  const { data, error, count } = await query;
  if (error) {
    throw new Error(`Failed to load paginated teams: ${error.message}`);
  }

  const total = count ?? 0;
  return {
    items: data ?? [],
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getTeamDetailForAdmin(teamId: string) {
  const supabase = getSupabaseAdmin();

  const [teamRes, partRes, payRes, histRes, credRes, emailRes] = await Promise.all([
    supabase.from('teams').select('*').eq('id', teamId).maybeSingle(),
    supabase
      .from('participants')
      .select('*')
      .eq('team_id', teamId)
      .order('participant_order', { ascending: true }),
    supabase.from('pdf_orders').select('verified_at:paid_at,transaction_id:reference,amount_inr:amount').eq('team_id',teamId).single(),
    supabase
      .from('registration_history')
      .select('*')
      .eq('team_id', teamId)
      .order('created_at', { ascending: false }),
    supabase
      .from('ctf_credentials')
      .select('id, participant_id, platform_username, credential_status, email_delivery_status, platform_provisioning_status, email_attempts, last_email_error, generated_at, email_sent_at')
      .eq('team_id', teamId),
    supabase
      .from('email_queue')
      .select('id, email_type, recipient_email, status, attempts, last_error, sent_at, created_at')
      .eq('team_id', teamId)
      .order('created_at', { ascending: false }),
  ]);

  if (teamRes.error || !teamRes.data) {
    throw new Error('Team not found');
  }

  return {
    team: {
      ...teamRes.data,
      participants: partRes.data ?? [],
      payments: payRes.data ?? null,
    },
    history: histRes.data ?? [],
    credentials: credRes.data ?? [],
    emails: emailRes.data ?? [],
  };
}
