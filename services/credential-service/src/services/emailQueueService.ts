import { getEnv } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { relay, deliveryKey } from '../email/relay.js';
import { paidConfirmation } from '../email/templates.js';
import { z } from 'zod';

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await getSupabaseAdmin().rpc(name, args);
  if (error) throw Error('Queue operation unavailable');
  return data;
}

export async function isOutgoingEmailsEnabled() {
  const { data, error } = await getSupabaseAdmin()
    .from('event_config')
    .select('outgoing_emails_enabled')
    .single();
  if (error) throw Error('Email switch unavailable');
  return data?.outgoing_emails_enabled === true;
}

export async function getEmailQueueSummary() {
  const { mailRelay, emailDailyLimit: limit } = getEnv();
  const [counts, enabled, health] = await Promise.all([
    rpc('get_email_queue_summary', { p_daily_limit: limit }),
    isOutgoingEmailsEnabled(),
    mailRelay ? relay(mailRelay, limit).catch(() => null) : null,
  ]);
  const installed = Number.isInteger(counts?.uncertain) && Number.isInteger(counts?.deferred);
  const healthy = installed && health?.status === 'healthy';
  return {
    ...counts,
    outgoing_emails_enabled: enabled,
    relay_health: !installed ? 'migration required' : !mailRelay ? 'disabled' : healthy ? 'healthy' : 'unavailable',
    remaining_today: healthy ? Math.min(counts.remaining_today, health.remaining) : null,
  };
}

type Job = {
  id: string;
  token: string;
  key: string;
  team: { to: string; size: number; names: string[]; team_name: string; registration_reference: string };
  event: Parameters<typeof paidConfirmation>[2];
};
export async function dispatch(
  job: Job,
  config: NonNullable<ReturnType<typeof getEnv>['mailRelay']>,
  limit: number,
) {
  let message;
  try {
    const { team, event } = job;
    if (
      !team ||
      !job.key ||
      team.names.length !== team.size ||
      !team.names.length ||
      team.names.length > 4
    )
      return 'retry';
    const to = z.string().email().parse(team.to);
    message = { to, ...paidConfirmation(team, team.names, event) };
  } catch {
    return 'retry';
  }
  const key = deliveryKey(job.key);
  try {
    const { status } = await relay(config, limit, key, message);
    if (status === 'busy') return 'retry';
    if (status === 'sent' || status === 'deferred') return status;
  } catch {
    /* No transport failure proves non-delivery. */
  }
  try {
    if ((await relay(config, limit, key)).status === 'sent') return 'sent';
  } catch {
    /* Quarantine until a signed positive lookup. */
  }
  return 'uncertain';
}

export async function processEmailQueue(batchSize = 5) {
  const { mailRelay, emailDailyLimit: limit } = getEnv();
  const end = Date.now() + 75000;
  const out = {
    claimedCount: 0,
    sentCount: 0,
    failedCount: 0,
    requeuedCount: 0,
    deferredCount: 0,
    uncertainCount: 0,
    pausedByKillSwitch: false,
  };
  if (!mailRelay || !(await isOutgoingEmailsEnabled())) return { ...out, pausedByKillSwitch: true };
  for (let i = 0; i < Math.min(batchSize, 5) && Date.now() < end; i++) {
    const job: Job | null = await rpc('claim_confirmation', { p_limit: limit });
    if (!job) break;
    out.claimedCount++;
    const result = await dispatch(job, mailRelay, limit);
    // A failed database acknowledgement leaves a fenced claim. Never repeat the send.
    const status = await rpc('finish_confirmation', {
      p_id: job.id,
      p_token: job.token,
      p_result: result,
    });
    if (status === 'sent') out.sentCount++;
    else if (status === 'failed') out.failedCount++;
    else if (status === 'queued') out.requeuedCount++;
    else if (status === 'deferred') out.deferredCount++;
    else out.uncertainCount++;
    if (result !== 'sent') break;
  }
  return out;
}

export async function inspectConfirmation(id: string) {
  const { mailRelay, emailDailyLimit: limit } = getEnv();
  const { data, error } = await getSupabaseAdmin()
    .from('email_queue')
    .select('idempotency_key')
    .eq('id', id)
    .eq('status', 'uncertain')
    .single();
  if (!mailRelay || error || !data) throw Error('Receipt unavailable');
  const receipt = await relay(mailRelay, limit, deliveryKey(data.idempotency_key));
  return {
    confirmed: receipt.status === 'sent' && (await rpc('confirm_receipt', { p_id: id })) === true,
  };
}

export async function requeueFailedEmails() {
  return { requeuedCount: await rpc('retry_confirmations') };
}
export async function listEmailQueueAuditRecords(params: {
  page: number;
  pageSize: number;
  status?: 'all' | 'queued' | 'processing' | 'sent' | 'failed' | 'deferred' | 'uncertain';
  emailType?: 'all' | 'registration_acknowledgement' | 'ctf_credentials';
}) {
  const supabase = getSupabaseAdmin();
  const page = Math.max(1, params.page);
  const pageSize = Math.min(100, Math.max(1, params.pageSize));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('email_queue')
    .select(
      `
      id,
      team_id,
      participant_id,
      email_type,
      recipient_email,
      status,
      attempts,
      resend_message_id,
      last_error,
      scheduled_for,
      sent_at,
      created_at,
      teams ( registration_reference, team_name, team_category, leader_name )
    `,
      { count: 'exact' },
    )
    .order('created_at', { ascending: false })
    .range(from, to);

  if (params.status && params.status !== 'all') {
    query = query.eq('status', params.status);
  }
  if (params.emailType && params.emailType !== 'all') {
    query = query.eq('email_type', params.emailType);
  }

  const { data, error, count } = await query;
  if (error) {
    throw Error('Queue history unavailable');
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
