-- ============================================================================
-- CyRA CTF 1.0 — Centralized Closure, Two-Stage Payment, Leader Email Control & Query Indexes
-- Preserves all existing registrations, payments, participants, documents, and credentials.
-- Non-destructive toward participant/registration data; only drops dynamic rules/FAQ columns
-- moved to static frontend pages (Section 7).
-- ============================================================================

-- 1. Centralized registration closure tracking + outgoing email kill-switch on event_config
ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS closure_reason TEXT NOT NULL DEFAULT 'open'
    CHECK (closure_reason IN ('open', 'manual_closed', 'deadline_reached', 'capacity_reached')),
  ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS outgoing_emails_enabled BOOLEAN NOT NULL DEFAULT false;

-- Synchronize initial closure_reason safely for existing deployments
UPDATE public.event_config
SET closure_reason = CASE
    WHEN registration_open = false THEN 'manual_closed'
    WHEN now() > registration_closes_at THEN 'deadline_reached'
    ELSE 'open'
  END,
  closed_at = CASE
    WHEN registration_open = false AND closed_at IS NULL THEN now()
    ELSE closed_at
  END
WHERE closure_reason = 'open';

-- Drop dynamic Rules/FAQ columns added by 0010 (now static frontend pages)
ALTER TABLE public.event_config
  DROP COLUMN IF EXISTS flag_format,
  DROP COLUMN IF EXISTS general_rules,
  DROP COLUMN IF EXISTS registration_team_rules,
  DROP COLUMN IF EXISTS round1_rules,
  DROP COLUMN IF EXISTS round2_rules,
  DROP COLUMN IF EXISTS scoring_tiebreaking_rules,
  DROP COLUMN IF EXISTS faq_items;

-- 2. Email queue indexes & metadata for team-leader consolidated emails
ALTER TABLE public.email_queue
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_email_queue_team_type
  ON public.email_queue (team_id, email_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_queue_status_created
  ON public.email_queue (status, created_at DESC);

-- 3. Composite & lookup indexes to eliminate slow scans and N+1 lookups
CREATE INDEX IF NOT EXISTS idx_teams_category_created
  ON public.teams (team_category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_teams_reg_pay_status
  ON public.teams (registration_status, payment_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_teams_leader_email_ci
  ON public.teams (lower(leader_email));

CREATE INDEX IF NOT EXISTS idx_reg_docs_team_type_upload
  ON public.registration_documents (team_id, document_type, upload_status);

CREATE INDEX IF NOT EXISTS idx_ctf_creds_team_email_status
  ON public.ctf_credentials (team_id, email_delivery_status);

CREATE INDEX IF NOT EXISTS idx_ctf_creds_generated_at
  ON public.ctf_credentials (generated_at DESC);

-- 4. Single-roundtrip aggregated dashboard summary RPC for admin overview
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() AND current_user <> 'service_role' THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT jsonb_build_object(
    'total_teams', COALESCE((SELECT count(*) FROM public.teams), 0),
    'active_teams', COALESCE((SELECT count(*) FROM public.teams WHERE registration_status <> 'rejected' AND upload_status IN ('submitted', 'payment_pending', 'payment_verified')), 0),
    'total_participants', COALESCE((SELECT sum(team_size) FROM public.teams WHERE registration_status <> 'rejected' AND upload_status IN ('submitted', 'payment_pending', 'payment_verified')), 0),
    'all_participants', COALESCE((SELECT sum(team_size) FROM public.teams), 0),
    'internal_teams', COALESCE((SELECT count(*) FROM public.teams WHERE team_category = 'internal'), 0),
    'external_teams', COALESCE((SELECT count(*) FROM public.teams WHERE team_category = 'external'), 0),
    'pending_payments', COALESCE((SELECT count(*) FROM public.teams WHERE payment_status = 'pending_verification'), 0),
    'approved_registrations', COALESCE((SELECT count(*) FROM public.teams WHERE registration_status = 'approved'), 0),
    'rejected_registrations', COALESCE((SELECT count(*) FROM public.teams WHERE registration_status = 'rejected'), 0),
    'failed_uploads', COALESCE((SELECT count(*) FROM public.teams WHERE upload_status = 'upload_failed'), 0),
    'verified_revenue_inr', COALESCE((SELECT sum(expected_amount_inr) FROM public.teams WHERE payment_status = 'approved'), 0),
    'credentials_generated', COALESCE((SELECT count(*) FROM public.ctf_credentials WHERE credential_status = 'credentials_generated'), 0),
    'emails_sent', COALESCE((SELECT count(*) FROM public.ctf_credentials WHERE email_delivery_status = 'email_sent'), 0),
    'emails_failed', COALESCE((SELECT count(*) FROM public.ctf_credentials WHERE email_delivery_status = 'email_failed'), 0),
    'emails_pending', COALESCE((SELECT count(*) FROM public.ctf_credentials WHERE email_delivery_status = 'pending'), 0),
    'platform_provisioned', COALESCE((SELECT count(*) FROM public.ctf_credentials WHERE platform_provisioning_status = 'platform_account_provisioned'), 0)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_summary() TO authenticated, service_role;

-- 5. Refresh PostgREST schema cache so new columns & RPCs are immediately visible
NOTIFY pgrst, 'reload schema';
