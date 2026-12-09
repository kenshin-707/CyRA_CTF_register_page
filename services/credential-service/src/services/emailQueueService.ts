import { getEnv } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { sendResendEmail } from '../email/resendClient.js';
import {
  buildAcknowledgementEmail,
  buildTeamCredentialsEmail,
  type TeamCredentialMemberRow,
} from '../email/templates.js';
import { decryptPassword } from '../security/crypto.js';

export interface EmailQueueSummary {
  daily_limit: number;
  sent_today: number;
  remaining_today: number;
  queued: number;
  processing: number;
  failed: number;
  total_sent: number;
  outgoing_emails_enabled: boolean;
}

export async function isOutgoingEmailsEnabled(): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from('event_config')
    .select('*')
    .limit(1)
    .maybeSingle();

  const row = data as { outgoing_emails_enabled?: boolean } | null;
  // Safe default during testing if column not yet migrated or unset
  return row?.outgoing_emails_enabled === true;
}

export async function getEmailQueueSummary(): Promise<EmailQueueSummary> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  const [{ data, error }, outgoingEnabled] = await Promise.all([
    supabase.rpc('get_email_queue_summary', {
      p_daily_limit: env.emailDailyLimit,
    }),
    isOutgoingEmailsEnabled(),
  ]);

  if (error || !data) {
    throw new Error(`Failed to read email queue summary: ${error?.message ?? 'Unknown error'}`);
  }

  return {
    ...(data as Omit<EmailQueueSummary, 'outgoing_emails_enabled'>),
    outgoing_emails_enabled: outgoingEnabled,
  };
}

/**
 * Stage 1: Enqueues a Registration Received email exclusively for the team leader.
 * Respects `outgoing_emails_enabled` and `EMAIL_DAILY_LIMIT` (default 90/day).
 */
export async function enqueueAcknowledgementEmail(params: {
  teamId: string;
  registrationReference: string;
}): Promise<{
  queued: boolean;
  sentImmediately: boolean;
  outgoingEmailsEnabled: boolean;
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

  const outgoingEnabled = await isOutgoingEmailsEnabled();
  if (outgoingEnabled) {
    await processEmailQueue(5);
  }

  const { data: queueRow } = await supabase
    .from('email_queue')
    .select('status')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  const summary = await getEmailQueueSummary();
  return {
    queued: true,
    sentImmediately: queueRow?.status === 'sent',
    outgoingEmailsEnabled: outgoingEnabled,
    summary,
  };
}

/**
 * Stage 2: Enqueues a consolidated Team Credentials email exclusively for the team leader
 * after payment verification. Prevents duplicate sends via deterministic `idempotency_key`.
 */
export async function enqueueTeamCredentialsEmail(params: {
  teamId: string;
  forceRetryIfFailed?: boolean;
}): Promise<{
  queued: boolean;
  alreadySent: boolean;
  sentImmediately: boolean;
  outgoingEmailsEnabled: boolean;
}> {
  const supabase = getSupabaseAdmin();

  const { data: team, error: teamErr } = await supabase
    .from('teams')
    .select('id, registration_reference, team_name, leader_email, payment_status, registration_status')
    .eq('id', params.teamId)
    .single();

  if (teamErr || !team) {
    throw new Error('Team not found for credential email queueing');
  }

  if (team.payment_status !== 'approved' || team.registration_status !== 'approved') {
    throw new Error('Team payment must be confirmed before sending credentials');
  }

  const idempotencyKey = `cyra-team-cred-${team.id}`;
  const { data: existing } = await supabase
    .from('email_queue')
    .select('id, status')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (existing?.status === 'sent') {
    return {
      queued: false,
      alreadySent: true,
      sentImmediately: true,
      outgoingEmailsEnabled: await isOutgoingEmailsEnabled(),
    };
  }

  if (existing && (existing.status === 'queued' || existing.status === 'processing')) {
    // Keep existing pending/processing queue item without duplicating
  } else if (existing && existing.status === 'failed') {
    if (params.forceRetryIfFailed) {
      await supabase
        .from('email_queue')
        .update({
          status: 'queued',
          recipient_email: team.leader_email,
          scheduled_for: new Date().toISOString(),
        })
        .eq('id', existing.id);
    }
  } else {
    await supabase.from('email_queue').insert({
      team_id: team.id,
      email_type: 'ctf_credentials',
      recipient_email: team.leader_email,
      idempotency_key: idempotencyKey,
      status: 'queued',
      scheduled_for: new Date().toISOString(),
    });
  }

  const outgoingEnabled = await isOutgoingEmailsEnabled();
  if (outgoingEnabled) {
    await processEmailQueue(5);
  }

  const { data: updatedRow } = await supabase
    .from('email_queue')
    .select('status')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  return {
    queued: true,
    alreadySent: updatedRow?.status === 'sent',
    sentImmediately: updatedRow?.status === 'sent',
    outgoingEmailsEnabled: outgoingEnabled,
  };
}

/**
 * Dispatches Stage 2 consolidated credentials for one team exclusively to its team leader,
 * updating `ctf_credentials` delivery state in one batched query per team.
 */
async function dispatchConsolidatedTeamCredentialEmail(params: {
  teamId: string;
  recipientEmail: string;
  idempotencyKey: string;
  attemptNumber: number;
  contactEmail?: string;
  contactPhone?: string;
  ctfPlatformUrl?: string | null;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  const [{ data: team, error: teamErr }, { data: credRows, error: credErr }] = await Promise.all([
    supabase
      .from('teams')
      .select(
        'id, registration_reference, team_name, team_category, leader_name, leader_email, payment_status, registration_status'
      )
      .eq('id', params.teamId)
      .single(),
    supabase
      .from('ctf_credentials')
      .select(
        `
        id,
        platform_username,
        encrypted_password,
        encryption_key_version,
        credential_status,
        email_attempts,
        participants!inner ( full_name, is_leader, participant_order )
      `
      )
      .eq('team_id', params.teamId)
      .eq('credential_status', 'credentials_generated'),
  ]);

  if (teamErr || !team) {
    return { success: false, error: 'Referenced team record not found' };
  }
  if (team.payment_status !== 'approved' || team.registration_status !== 'approved') {
    return { success: false, error: 'Team payment is not yet verified/approved' };
  }
  if (credErr || !credRows || credRows.length === 0) {
    return { success: false, error: 'Team credentials have not been generated yet' };
  }

  const sortedCreds = [...credRows].sort((a, b) => {
    const pa = Array.isArray(a.participants) ? a.participants[0] : a.participants;
    const pb = Array.isArray(b.participants) ? b.participants[0] : b.participants;
    return Number(pa?.participant_order ?? 1) - Number(pb?.participant_order ?? 1);
  });

  const members: TeamCredentialMemberRow[] = sortedCreds.map((row) => {
    const p = Array.isArray(row.participants) ? row.participants[0] : row.participants;
    return {
      fullName: (p?.full_name as string) ?? 'Participant',
      ctfUsername: row.platform_username as string,
      password: decryptPassword(
        row.encrypted_password as string,
        env.encryptionKeys,
        row.encryption_key_version as string
      ),
      isLeader: Boolean(p?.is_leader),
    };
  });

  const content = buildTeamCredentialsEmail({
    registrationReference: team.registration_reference as string,
    teamName: team.team_name as string,
    teamCategory: team.team_category as 'internal' | 'external',
    leaderName: team.leader_name as string,
    ctfPlatformUrl: params.ctfPlatformUrl,
    members,
    contactEmail: params.contactEmail,
    contactPhone: params.contactPhone,
  });

  // Always deliver exclusively to the team leader's email
  const targetEmail = (team.leader_email as string)?.trim() || params.recipientEmail;
  const sendResult = await sendResendEmail({
    to: targetEmail,
    content,
    idempotencyKey: `${params.idempotencyKey}-try-${params.attemptNumber}`,
  });

  const maxExistingAttempt = sortedCreds.reduce(
    (max, r) => Math.max(max, Number(r.email_attempts ?? 0)),
    0
  );
  const nextCredAttempts = maxExistingAttempt + 1;

  if (sendResult.success) {
    await supabase
      .from('ctf_credentials')
      .update({
        email_delivery_status: 'email_sent',
        email_attempts: nextCredAttempts,
        resend_message_id: sendResult.messageId ?? null,
        last_email_error: null,
        email_sent_at: new Date().toISOString(),
      })
      .eq('team_id', params.teamId);
  } else {
    await supabase
      .from('ctf_credentials')
      .update({
        email_delivery_status: 'email_failed',
        email_attempts: nextCredAttempts,
        last_email_error: String(sendResult.error || 'Email delivery failed').slice(0, 500),
      })
      .eq('team_id', params.teamId);
  }

  return sendResult;
}

/**
 * Atomically claims queued emails (Stage 1 acknowledgements & Stage 2 consolidated team credentials)
 * via `claim_daily_email_batch`, respecting `outgoing_emails_enabled` and `EMAIL_DAILY_LIMIT`.
 */
export async function processEmailQueue(batchSize = 25): Promise<{
  claimedCount: number;
  sentCount: number;
  failedCount: number;
  requeuedCount: number;
  pausedByKillSwitch: boolean;
  summary: EmailQueueSummary;
}> {
  const supabase = getSupabaseAdmin();
  const env = getEnv();

  const { data: cfgRow } = await supabase
    .from('event_config')
    .select('*')
    .limit(1)
    .maybeSingle();

  const cfg = cfgRow as {
    outgoing_emails_enabled?: boolean;
    contact_email?: string | null;
    contact_phone?: string | null;
    ctf_platform_url?: string | null;
  } | null;

  if (cfg?.outgoing_emails_enabled !== true) {
    const summary = await getEmailQueueSummary();
    return {
      claimedCount: 0,
      sentCount: 0,
      failedCount: 0,
      requeuedCount: 0,
      pausedByKillSwitch: true,
      summary,
    };
  }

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

  let sentCount = 0;
  let failedCount = 0;
  let requeuedCount = 0;

  for (const item of items) {
    try {
      if (!item.team_id) {
        await supabase
          .from('email_queue')
          .update({
            status: 'failed',
            last_error: 'Missing team_id reference on queued email',
          })
          .eq('id', item.id);
        failedCount += 1;
        continue;
      }

      if (item.email_type === 'registration_acknowledgement') {
        const { data: team, error: teamErr } = await supabase
          .from('teams')
          .select(
            'registration_reference, team_name, team_category, team_size, expected_amount_inr, leader_name, leader_email, transaction_id'
          )
          .eq('id', item.team_id)
          .single();

        if (teamErr || !team) {
          await supabase
            .from('email_queue')
            .update({ status: 'failed', last_error: 'Referenced team record not found' })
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
          contactEmail: cfg?.contact_email ?? undefined,
          contactPhone: cfg?.contact_phone ?? undefined,
        });

        // Always deliver exclusively to the team leader
        const sendResult = await sendResendEmail({
          to: (team.leader_email as string) || item.recipient_email,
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
              last_error: String(sendResult.error ?? 'Unknown email delivery error').slice(0, 500),
              scheduled_for: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
            })
            .eq('id', item.id);
          if (exhausted) failedCount += 1;
          else requeuedCount += 1;
        }
      } else if (item.email_type === 'ctf_credentials') {
        const sendResult = await dispatchConsolidatedTeamCredentialEmail({
          teamId: item.team_id,
          recipientEmail: item.recipient_email,
          idempotencyKey: item.idempotency_key,
          attemptNumber: item.attempts,
          contactEmail: cfg?.contact_email ?? undefined,
          contactPhone: cfg?.contact_phone ?? undefined,
          ctfPlatformUrl: cfg?.ctf_platform_url ?? undefined,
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
              last_error: String(sendResult.error ?? 'Credential email delivery failed').slice(0, 500),
              scheduled_for: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
            })
            .eq('id', item.id);
          if (exhausted) failedCount += 1;
          else requeuedCount += 1;
        }
      } else {
        await supabase
          .from('email_queue')
          .update({
            status: 'failed',
            last_error: `Unsupported queued email type: ${item.email_type}`,
          })
          .eq('id', item.id);
        failedCount += 1;
      }
    } catch (err) {
      const safeErr = err instanceof Error ? err.message.slice(0, 500) : 'Unexpected email worker error';
      await supabase
        .from('email_queue')
        .update({
          status: item.attempts >= 5 ? 'failed' : 'queued',
          last_error: safeErr,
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
    pausedByKillSwitch: false,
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

export async function listEmailQueueAuditRecords(params: {
  page: number;
  pageSize: number;
  status?: 'all' | 'queued' | 'processing' | 'sent' | 'failed';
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
      { count: 'exact' }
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
    throw new Error(`Failed to fetch email queue audit records: ${error.message}`);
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
