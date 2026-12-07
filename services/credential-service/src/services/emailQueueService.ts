import { getEnv } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { sendResendEmail } from '../email/resendClient.js';
import { buildAcknowledgementEmail } from '../email/templates.js';

export interface EmailQueueSummary {
  daily_limit: number;
  sent_today: number;
  remaining_today: number;
  queued: number;
  processing: number;
  failed: number;
  total_sent: number;
}

export async function getEmailQueueSummary(): Promise<EmailQueueSummary> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  const { data, error } = await supabase.rpc('get_email_queue_summary', {
    p_daily_limit: env.emailDailyLimit,
  });

  if (error || !data) {
    throw new Error(`Failed to read email queue summary: ${error?.message ?? 'Unknown error'}`);
  }

  return data as EmailQueueSummary;
}

/**
 * Enqueues a registration confirmation email idempotently into Supabase `email_queue`.
 * Attempts immediate delivery if today's Resend quota (`EMAIL_DAILY_LIMIT`, default 90/day)
 * has capacity; otherwise stays queued for automated/manual processing.
 */
export async function enqueueAcknowledgementEmail(params: {
  teamId: string;
  registrationReference: string;
}): Promise<{
  queued: boolean;
  sentImmediately: boolean;
  summary: EmailQueueSummary;
}> {
  const supabase = getSupabaseAdmin();

  const { data: team, error: teamErr } = await supabase
    .from('teams')
    .select(
      'id, registration_reference, team_name, team_category, team_size, expected_amount_inr, leader_name, leader_email, transaction_id'
    )
    .eq('id', params.teamId)
    .eq('registration_reference', params.registrationReference)
    .single();

  if (teamErr || !team) {
    throw new Error('Matching registration not found');
  }

  const idempotencyKey = `cyra-ack-${team.id}-${team.registration_reference}`;
  await supabase.from('email_queue').upsert(
    {
      team_id: team.id,
      email_type: 'registration_acknowledgement',
      recipient_email: team.leader_email,
      idempotency_key: idempotencyKey,
      status: 'queued',
      scheduled_for: new Date().toISOString(),
    },
    { onConflict: 'idempotency_key', ignoreDuplicates: true }
  );

  // Immediately try draining a small batch up to remaining daily quota
  await processEmailQueue(5);

  const { data: queueRow } = await supabase
    .from('email_queue')
    .select('status')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  const summary = await getEmailQueueSummary();
  return {
    queued: true,
    sentImmediately: queueRow?.status === 'sent',
    summary,
  };
}

/**
 * Atomically claims queued confirmation emails via Supabase `claim_daily_email_batch`
 * (using advisory xact lock + `FOR UPDATE SKIP LOCKED`) so total daily sends never exceed `EMAIL_DAILY_LIMIT`.
 */
export async function processEmailQueue(batchSize = 25): Promise<{
  claimedCount: number;
  sentCount: number;
  failedCount: number;
  requeuedCount: number;
  summary: EmailQueueSummary;
}> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  const { data: claimedRows, error: claimErr } = await supabase.rpc('claim_daily_email_batch', {
    p_daily_limit: env.emailDailyLimit,
    p_batch_size: batchSize,
  });

  if (claimErr) {
    throw new Error(`Failed to claim email batch: ${claimErr.message}`);
  }

  const items = (claimedRows ?? []) as Array<{
    id: string;
    team_id: string | null;
    email_type: string;
    recipient_email: string;
    idempotency_key: string;
    attempts: number;
  }>;

  const { data: contactCfg } = await supabase
    .from('event_config')
    .select('contact_email, contact_phone')
    .limit(1)
    .maybeSingle();

  let sentCount = 0;
  let failedCount = 0;
  let requeuedCount = 0;

  for (const item of items) {
    try {
      if (item.email_type !== 'registration_acknowledgement' || !item.team_id) {
        await supabase
          .from('email_queue')
          .update({
            status: 'failed',
            last_error: `Unsupported queued email type: ${item.email_type}`,
          })
          .eq('id', item.id);
        failedCount += 1;
        continue;
      }

      const { data: team, error: teamErr } = await supabase
        .from('teams')
        .select(
          'registration_reference, team_name, team_category, team_size, expected_amount_inr, leader_name, transaction_id'
        )
        .eq('id', item.team_id)
        .single();

      if (teamErr || !team) {
        await supabase
          .from('email_queue')
          .update({
            status: 'failed',
            last_error: 'Referenced team record not found',
          })
          .eq('id', item.id);
        failedCount += 1;
        continue;
      }

      const content = buildAcknowledgementEmail({
        registrationReference: team.registration_reference as string,
        teamName: team.team_name as string,
        teamCategory: team.team_category as 'internal' | 'external',
        teamSize: team.team_size as number,
        expectedAmountInr: team.expected_amount_inr as number,
        leaderName: team.leader_name as string,
        transactionId: team.transaction_id as string,
        contactEmail: (contactCfg?.contact_email as string | null) ?? undefined,
        contactPhone: (contactCfg?.contact_phone as string | null) ?? undefined,
      });

      const sendResult = await sendResendEmail({
        to: item.recipient_email,
        content,
        idempotencyKey: `${item.idempotency_key}-try-${item.attempts}`,
      });

      if (sendResult.success) {
        await supabase
          .from('email_queue')
          .update({
            status: 'sent',
            resend_message_id: sendResult.messageId ?? null,
            last_error: null,
            sent_at: new Date().toISOString(),
          })
          .eq('id', item.id);
        sentCount += 1;
      } else {
        const exhausted = item.attempts >= 5;
        await supabase
          .from('email_queue')
          .update({
            status: exhausted ? 'failed' : 'queued',
            last_error: sendResult.error ?? 'Unknown Resend delivery error',
            scheduled_for: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          })
          .eq('id', item.id);
        if (exhausted) failedCount += 1;
        else requeuedCount += 1;
      }
    } catch (err) {
      await supabase
        .from('email_queue')
        .update({
          status: item.attempts >= 5 ? 'failed' : 'queued',
          last_error: err instanceof Error ? err.message : 'Unexpected email worker error',
          scheduled_for: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        })
        .eq('id', item.id);
      if (item.attempts >= 5) failedCount += 1;
      else requeuedCount += 1;
    }
  }

  const summary = await getEmailQueueSummary();
  return {
    claimedCount: items.length,
    sentCount,
    failedCount,
    requeuedCount,
    summary,
  };
}

export async function requeueFailedEmails(): Promise<{ requeuedCount: number }> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('email_queue')
    .update({
      status: 'queued',
      scheduled_for: new Date().toISOString(),
    })
    .eq('status', 'failed')
    .select('id');

  if (error) {
    throw new Error(`Failed to requeue failed emails: ${error.message}`);
  }

  return { requeuedCount: data?.length ?? 0 };
}
