-- ============================================================================
-- CyRA CTF 1.0 — Availability Hardening, Unique Usernames & Policy Consent
-- Safe to run multiple times (idempotent).
-- ============================================================================

-- 1. Terms & Privacy Policy acceptance audit columns on teams
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS terms_accepted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS privacy_policy_accepted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS policy_accepted_at TIMESTAMPTZ;

-- 2. Trim/normalize participant fields & enforce trimmed unique indexes globally
CREATE OR REPLACE FUNCTION public.normalize_participant_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.full_name := btrim(NEW.full_name);
  NEW.ctf_username := btrim(NEW.ctf_username);
  NEW.college_name := btrim(NEW.college_name);
  NEW.phone_number := btrim(NEW.phone_number);
  NEW.email := btrim(NEW.email);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_participant_fields ON public.participants;
CREATE TRIGGER trg_normalize_participant_fields
  BEFORE INSERT OR UPDATE ON public.participants
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_participant_fields();

CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_ctf_username_norm
  ON public.participants (lower(btrim(ctf_username)));

CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_email_norm
  ON public.participants (lower(btrim(email)));

-- 3. Privacy-safe availability check (never leaks stored PII or DB casing)
CREATE OR REPLACE FUNCTION public.check_registration_availability(
  p_team_name TEXT DEFAULT NULL,
  p_usernames TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_emails TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_transaction_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_taken_usernames TEXT[];
  v_taken_emails TEXT[];
  v_team_taken BOOLEAN := false;
  v_tx_taken BOOLEAN := false;
BEGIN
  IF p_team_name IS NOT NULL AND btrim(p_team_name) <> '' THEN
    SELECT EXISTS(
      SELECT 1 FROM public.teams WHERE lower(btrim(team_name)) = lower(btrim(p_team_name))
    ) INTO v_team_taken;
  END IF;

  IF p_transaction_id IS NOT NULL AND btrim(p_transaction_id) <> '' THEN
    SELECT EXISTS(
      SELECT 1 FROM public.payments WHERE btrim(transaction_id) = btrim(p_transaction_id)
    ) INTO v_tx_taken;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT lower(btrim(u))), ARRAY[]::TEXT[])
  INTO v_taken_usernames
  FROM unnest(p_usernames) AS u
  WHERE btrim(u) <> ''
    AND EXISTS (
      SELECT 1 FROM public.participants p WHERE lower(btrim(p.ctf_username)) = lower(btrim(u))
    );

  SELECT COALESCE(array_agg(DISTINCT lower(btrim(e))), ARRAY[]::TEXT[])
  INTO v_taken_emails
  FROM unnest(p_emails) AS e
  WHERE btrim(e) <> ''
    AND EXISTS (
      SELECT 1 FROM public.participants p WHERE lower(btrim(p.email)) = lower(btrim(e))
    );

  RETURN jsonb_build_object(
    'team_name_taken', v_team_taken,
    'transaction_id_taken', v_tx_taken,
    'taken_usernames', v_taken_usernames,
    'taken_emails', v_taken_emails
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_registration_availability(TEXT, TEXT[], TEXT[], TEXT) TO anon, authenticated;
