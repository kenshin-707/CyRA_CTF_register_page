-- ============================================================================
-- CyRA CTF 1.0 — Daily-Capped Confirmation Email Queue (90 emails/day default)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.email_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
  participant_id UUID REFERENCES public.participants(id) ON DELETE CASCADE,
  email_type TEXT NOT NULL CHECK (email_type IN ('registration_acknowledgement', 'ctf_credentials')),
  recipient_email TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  resend_message_id TEXT,
  last_error TEXT,
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_queue_pending
  ON public.email_queue (status, scheduled_for, created_at)
  WHERE status = 'queued';

CREATE INDEX IF NOT EXISTS idx_email_queue_sent_at
  ON public.email_queue (sent_at DESC)
  WHERE status = 'sent';

DROP TRIGGER IF EXISTS trg_email_queue_updated_at ON public.email_queue;
CREATE TRIGGER trg_email_queue_updated_at
  BEFORE UPDATE ON public.email_queue
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.email_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view email queue"
  ON public.email_queue FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- Atomically claims up to p_batch_size queued emails without exceeding p_daily_limit sent today (UTC).
CREATE OR REPLACE FUNCTION public.claim_daily_email_batch(
  p_daily_limit INTEGER DEFAULT 90,
  p_batch_size INTEGER DEFAULT 25
)
RETURNS SETOF public.email_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day_start TIMESTAMPTZ := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_sent_today INTEGER;
  v_remaining INTEGER;
  v_claim_limit INTEGER;
BEGIN
  -- Serialize daily quota calculation across concurrent Cloud Run / Scheduler workers
  PERFORM pg_advisory_xact_lock(hashtext('cyra_daily_email_queue_lock'));

  SELECT count(*)::INTEGER
  INTO v_sent_today
  FROM public.email_queue
  WHERE status = 'sent'
    AND sent_at >= v_day_start;

  v_remaining := GREATEST(0, p_daily_limit - v_sent_today);
  v_claim_limit := LEAST(GREATEST(0, p_batch_size), v_remaining);

  IF v_claim_limit = 0 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH picked AS (
    SELECT q.id
    FROM public.email_queue q
    WHERE q.status = 'queued'
      AND q.scheduled_for <= now()
    ORDER BY q.created_at ASC
    LIMIT v_claim_limit
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.email_queue eq
  SET status = 'processing',
      attempts = eq.attempts + 1,
      updated_at = now()
  FROM picked
  WHERE eq.id = picked.id
  RETURNING eq.*;
END;
$$;

-- Returns daily quota usage for admin monitoring
CREATE OR REPLACE FUNCTION public.get_email_queue_summary(
  p_daily_limit INTEGER DEFAULT 90
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day_start TIMESTAMPTZ := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_sent_today INTEGER;
  v_queued INTEGER;
  v_processing INTEGER;
  v_failed INTEGER;
  v_total_sent INTEGER;
BEGIN
  SELECT count(*)::INTEGER INTO v_sent_today
  FROM public.email_queue WHERE status = 'sent' AND sent_at >= v_day_start;

  SELECT count(*)::INTEGER INTO v_queued
  FROM public.email_queue WHERE status = 'queued';

  SELECT count(*)::INTEGER INTO v_processing
  FROM public.email_queue WHERE status = 'processing';

  SELECT count(*)::INTEGER INTO v_failed
  FROM public.email_queue WHERE status = 'failed';

  SELECT count(*)::INTEGER INTO v_total_sent
  FROM public.email_queue WHERE status = 'sent';

  RETURN jsonb_build_object(
    'daily_limit', p_daily_limit,
    'sent_today', v_sent_today,
    'remaining_today', GREATEST(0, p_daily_limit - v_sent_today),
    'queued', v_queued,
    'processing', v_processing,
    'failed', v_failed,
    'total_sent', v_total_sent
  );
END;
$$;
