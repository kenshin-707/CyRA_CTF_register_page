-- ============================================================================
-- CyRA CTF 1.0 — Row Level Security, Triggers, and Server-Side RPC Functions
-- ============================================================================

-- 1. Automatic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'event_config',
    'admin_users',
    'teams',
    'participants',
    'payments',
    'ctf_credentials',
    'internal_awards'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END;
$$;

-- 2. Enforce payment amount strictly equals team_size * 250 on the database server
CREATE OR REPLACE FUNCTION public.enforce_payment_amount_matches_team()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_team_size INTEGER;
  v_fee INTEGER;
BEGIN
  SELECT team_size INTO v_team_size FROM public.teams WHERE id = NEW.team_id;
  IF v_team_size IS NULL THEN
    RAISE EXCEPTION 'Referenced team % does not exist', NEW.team_id;
  END IF;

  SELECT COALESCE(fee_per_participant_inr, 250) INTO v_fee FROM public.event_config LIMIT 1;
  v_fee := COALESCE(v_fee, 250);

  IF NEW.amount_inr <> v_team_size * v_fee THEN
    RAISE EXCEPTION 'Payment amount % INR does not match expected team fee % INR', NEW.amount_inr, v_team_size * v_fee;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_payment_amount ON public.payments;
CREATE TRIGGER trg_enforce_payment_amount
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_payment_amount_matches_team();

-- 3. Admin authorization helper functions
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_admin_role(required_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE id = auth.uid()
      AND is_active = true
      AND role = ANY(required_roles)
  );
$$;

-- 4. Enable Row Level Security on all tables
ALTER TABLE public.event_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internal_awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credential_export_audit_logs ENABLE ROW LEVEL SECURITY;

-- Public read access for event configuration
CREATE POLICY "Public can read event config"
  ON public.event_config FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Admins can update event config"
  ON public.event_config FOR UPDATE
  TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'admin']))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'admin']));

-- Admin users policies
CREATE POLICY "Admins can read own and peer admin records"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY "Super admins can manage admin users"
  ON public.admin_users FOR ALL
  TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin']))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin']));

-- Sensitive tables: strictly admin-only via RLS (public inserts happen through SECURITY DEFINER RPC)
CREATE POLICY "Admins can read teams"
  ON public.teams FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can update teams"
  ON public.teams FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can read participants"
  ON public.participants FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can read payments"
  ON public.payments FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can update payments"
  ON public.payments FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can read credential statuses"
  ON public.ctf_credentials FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can update credential provisioning status"
  ON public.ctf_credentials FOR UPDATE
  TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'admin']))
  WITH CHECK (public.has_admin_role(ARRAY['super_admin', 'admin']));

-- Defense in depth: revoke direct SELECT on encrypted_password from browser roles
REVOKE SELECT (encrypted_password) ON public.ctf_credentials FROM anon, authenticated;

CREATE POLICY "Admins can manage internal awards"
  ON public.internal_awards FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can read and insert registration history"
  ON public.registration_history FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can insert registration history"
  ON public.registration_history FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can read export audit logs"
  ON public.credential_export_audit_logs FOR SELECT
  TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'admin']));

-- 5. Server-side Team Registration RPC
-- Computes team size & total fee server-side, validates uniqueness, saves atomically.
CREATE OR REPLACE FUNCTION public.register_team(
  p_team_name TEXT,
  p_team_category TEXT,
  p_college_name TEXT,
  p_transaction_id TEXT,
  p_screenshot_path TEXT,
  p_participants JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_config public.event_config%ROWTYPE;
  v_team_size INTEGER;
  v_expected_amount INTEGER;
  v_team_id UUID;
  v_leader_id UUID;
  v_reg_ref TEXT;
  v_participant JSONB;
  v_participant_id UUID;
  v_idx INTEGER := 0;
  v_leader_count INTEGER := 0;
  v_leader_name TEXT;
  v_leader_email TEXT;
  v_leader_phone TEXT;
  v_seen_usernames TEXT[] := ARRAY[]::TEXT[];
  v_seen_emails TEXT[] := ARRAY[]::TEXT[];
  v_uname TEXT;
  v_email TEXT;
  v_attempts INTEGER := 0;
BEGIN
  -- Load event configuration
  SELECT * INTO v_config FROM public.event_config LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event configuration is missing';
  END IF;

  IF NOT v_config.registration_open OR now() > v_config.registration_closes_at THEN
    RAISE EXCEPTION 'Registration for CyRA CTF 1.0 is closed';
  END IF;

  -- Validate team inputs
  IF trim(COALESCE(p_team_name, '')) = '' THEN
    RAISE EXCEPTION 'Team name is required';
  END IF;

  IF p_team_category NOT IN ('internal', 'external') THEN
    RAISE EXCEPTION 'Invalid team category';
  END IF;

  IF trim(COALESCE(p_college_name, '')) = '' THEN
    RAISE EXCEPTION 'College name is required';
  END IF;

  IF trim(COALESCE(p_transaction_id, '')) = '' THEN
    RAISE EXCEPTION 'Transaction ID is required';
  END IF;

  IF trim(COALESCE(p_screenshot_path, '')) = '' THEN
    RAISE EXCEPTION 'Payment screenshot is required';
  END IF;

  IF p_participants IS NULL OR jsonb_typeof(p_participants) <> 'array' THEN
    RAISE EXCEPTION 'Participants must be a JSON array';
  END IF;

  v_team_size := jsonb_array_length(p_participants);
  IF v_team_size < v_config.min_team_size OR v_team_size > v_config.max_team_size THEN
    RAISE EXCEPTION 'Team size must be between % and % participants', v_config.min_team_size, v_config.max_team_size;
  END IF;

  -- Server-side amount calculation (never trusts client total)
  v_expected_amount := v_team_size * v_config.fee_per_participant_inr;

  -- Validate participants array before inserting
  FOR v_participant IN SELECT * FROM jsonb_array_elements(p_participants)
  LOOP
    v_uname := lower(trim(COALESCE(v_participant->>'ctf_username', '')));
    v_email := lower(trim(COALESCE(v_participant->>'email', '')));

    IF trim(COALESCE(v_participant->>'full_name', '')) = '' THEN
      RAISE EXCEPTION 'Every participant must have a full name';
    END IF;
    IF v_uname = '' OR length(v_uname) < 3 THEN
      RAISE EXCEPTION 'Every participant must have a CTF username (min 3 characters)';
    END IF;
    IF trim(COALESCE(v_participant->>'college_name', '')) = '' THEN
      RAISE EXCEPTION 'Every participant must have a college name';
    END IF;
    IF trim(COALESCE(v_participant->>'phone_number', '')) = '' THEN
      RAISE EXCEPTION 'Every participant must have a phone number';
    END IF;
    IF v_email = '' OR position('@' IN v_email) = 0 THEN
      RAISE EXCEPTION 'Every participant must have a valid email address';
    END IF;
    IF trim(COALESCE(v_participant->>'college_id_path', '')) = '' THEN
      RAISE EXCEPTION 'Every participant must upload a college ID image';
    END IF;

    IF v_uname = ANY(v_seen_usernames) THEN
      RAISE EXCEPTION 'Duplicate CTF username within team: %', v_participant->>'ctf_username';
    END IF;
    IF v_email = ANY(v_seen_emails) THEN
      RAISE EXCEPTION 'Duplicate email address within team: %', v_participant->>'email';
    END IF;

    v_seen_usernames := array_append(v_seen_usernames, v_uname);
    v_seen_emails := array_append(v_seen_emails, v_email);

    IF COALESCE((v_participant->>'is_leader')::BOOLEAN, false) THEN
      v_leader_count := v_leader_count + 1;
      v_leader_name := trim(v_participant->>'full_name');
      v_leader_email := trim(v_participant->>'email');
      v_leader_phone := trim(v_participant->>'phone_number');
    END IF;
  END LOOP;

  IF v_leader_count <> 1 THEN
    RAISE EXCEPTION 'Exactly one participant must be designated as team leader';
  END IF;

  -- Check existing duplicates cleanly for better error messages
  IF EXISTS (SELECT 1 FROM public.teams WHERE lower(team_name) = lower(trim(p_team_name))) THEN
    RAISE EXCEPTION 'Team name "%" is already registered', trim(p_team_name);
  END IF;

  IF EXISTS (SELECT 1 FROM public.payments WHERE transaction_id = trim(p_transaction_id)) THEN
    RAISE EXCEPTION 'Transaction ID "%" has already been submitted', trim(p_transaction_id);
  END IF;

  IF EXISTS (SELECT 1 FROM public.participants WHERE lower(ctf_username) = ANY(v_seen_usernames)) THEN
    RAISE EXCEPTION 'One or more CTF usernames are already registered';
  END IF;

  IF EXISTS (SELECT 1 FROM public.participants WHERE lower(email) = ANY(v_seen_emails)) THEN
    RAISE EXCEPTION 'One or more participant email addresses are already registered';
  END IF;

  -- Generate unique registration reference
  LOOP
    v_attempts := v_attempts + 1;
    v_reg_ref := 'CYRA-2027-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.teams WHERE registration_reference = v_reg_ref);
    IF v_attempts > 10 THEN
      RAISE EXCEPTION 'Unable to allocate unique registration reference';
    END IF;
  END LOOP;

  -- Insert team
  INSERT INTO public.teams (
    registration_reference,
    team_name,
    team_category,
    team_size,
    college_name,
    leader_name,
    leader_email,
    leader_phone,
    transaction_id,
    expected_amount_inr,
    payment_status,
    registration_status
  ) VALUES (
    v_reg_ref,
    trim(p_team_name),
    p_team_category,
    v_team_size,
    trim(p_college_name),
    v_leader_name,
    v_leader_email,
    v_leader_phone,
    trim(p_transaction_id),
    v_expected_amount,
    'pending_verification',
    'pending_verification'
  )
  RETURNING id INTO v_team_id;

  -- Insert participants
  FOR v_participant IN SELECT * FROM jsonb_array_elements(p_participants)
  LOOP
    v_idx := v_idx + 1;
    INSERT INTO public.participants (
      team_id,
      full_name,
      ctf_username,
      college_name,
      phone_number,
      email,
      college_id_path,
      is_leader,
      participant_order
    ) VALUES (
      v_team_id,
      trim(v_participant->>'full_name'),
      trim(v_participant->>'ctf_username'),
      trim(v_participant->>'college_name'),
      trim(v_participant->>'phone_number'),
      trim(v_participant->>'email'),
      trim(v_participant->>'college_id_path'),
      COALESCE((v_participant->>'is_leader')::BOOLEAN, false),
      v_idx
    )
    RETURNING id INTO v_participant_id;

    IF COALESCE((v_participant->>'is_leader')::BOOLEAN, false) THEN
      v_leader_id := v_participant_id;
    END IF;
  END LOOP;

  UPDATE public.teams
  SET leader_participant_id = v_leader_id
  WHERE id = v_team_id;

  -- Insert payment record
  INSERT INTO public.payments (
    team_id,
    transaction_id,
    amount_inr,
    screenshot_path,
    verification_status
  ) VALUES (
    v_team_id,
    trim(p_transaction_id),
    v_expected_amount,
    trim(p_screenshot_path),
    'pending_verification'
  );

  -- Record initial history
  INSERT INTO public.registration_history (
    team_id,
    action,
    previous_status,
    new_status,
    notes,
    actor_email
  ) VALUES (
    v_team_id,
    'registration_submitted',
    NULL,
    'pending_verification',
    format('Team registered (%s, %s participants, ₹%s)', p_team_category, v_team_size, v_expected_amount),
    v_leader_email
  );

  RETURN jsonb_build_object(
    'team_id', v_team_id,
    'registration_reference', v_reg_ref,
    'team_name', trim(p_team_name),
    'team_category', p_team_category,
    'team_size', v_team_size,
    'expected_amount_inr', v_expected_amount,
    'payment_status', 'pending_verification',
    'registration_status', 'pending_verification',
    'leader_email', v_leader_email,
    'leader_name', v_leader_name
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_team(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;

-- 6. Admin verification RPC (payment & registration decisions with atomic audit trail)
CREATE OR REPLACE FUNCTION public.admin_review_team(
  p_team_id UUID,
  p_payment_status TEXT,
  p_registration_status TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin public.admin_users%ROWTYPE;
  v_team public.teams%ROWTYPE;
BEGIN
  SELECT * INTO v_admin FROM public.admin_users WHERE id = auth.uid() AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: active admin account required';
  END IF;

  IF p_payment_status NOT IN ('pending_verification', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid payment status';
  END IF;

  IF p_registration_status NOT IN ('pending_verification', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid registration status';
  END IF;

  IF p_registration_status = 'approved' AND p_payment_status <> 'approved' THEN
    RAISE EXCEPTION 'Registration cannot be approved until payment is approved';
  END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found';
  END IF;

  UPDATE public.payments
  SET verification_status = p_payment_status,
      verification_notes = p_notes,
      verified_by = v_admin.id,
      verified_at = now()
  WHERE team_id = p_team_id;

  UPDATE public.teams
  SET payment_status = p_payment_status,
      registration_status = p_registration_status,
      review_notes = p_notes,
      reviewed_by = v_admin.id,
      reviewed_at = now()
  WHERE id = p_team_id;

  INSERT INTO public.registration_history (
    team_id,
    action,
    previous_status,
    new_status,
    notes,
    actor_id,
    actor_email
  ) VALUES (
    p_team_id,
    'admin_review',
    format('payment:%s|reg:%s', v_team.payment_status, v_team.registration_status),
    format('payment:%s|reg:%s', p_payment_status, p_registration_status),
    COALESCE(p_notes, 'Status updated by administrator'),
    v_admin.id,
    v_admin.email
  );

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'payment_status', p_payment_status,
    'registration_status', p_registration_status,
    'reviewed_by', v_admin.email,
    'reviewed_at', now()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_review_team(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 7. Availability check helper for frontend validation (does not expose PII)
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
  IF p_team_name IS NOT NULL AND trim(p_team_name) <> '' THEN
    SELECT EXISTS(SELECT 1 FROM public.teams WHERE lower(team_name) = lower(trim(p_team_name)))
    INTO v_team_taken;
  END IF;

  IF p_transaction_id IS NOT NULL AND trim(p_transaction_id) <> '' THEN
    SELECT EXISTS(SELECT 1 FROM public.payments WHERE transaction_id = trim(p_transaction_id))
    INTO v_tx_taken;
  END IF;

  SELECT COALESCE(array_agg(ctf_username), ARRAY[]::TEXT[])
  INTO v_taken_usernames
  FROM public.participants
  WHERE lower(ctf_username) = ANY(SELECT lower(u) FROM unnest(p_usernames) AS u);

  SELECT COALESCE(array_agg(email), ARRAY[]::TEXT[])
  INTO v_taken_emails
  FROM public.participants
  WHERE lower(email) = ANY(SELECT lower(e) FROM unnest(p_emails) AS e);

  RETURN jsonb_build_object(
    'team_name_taken', v_team_taken,
    'transaction_id_taken', v_tx_taken,
    'taken_usernames', v_taken_usernames,
    'taken_emails', v_taken_emails
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_registration_availability(TEXT, TEXT[], TEXT[], TEXT) TO anon, authenticated;
