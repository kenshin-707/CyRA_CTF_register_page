-- ============================================================================
-- CyRA CTF 1.0 — Initial Database Schema
-- Department of Cyber Security and AI & ML, Sree Sakthi Engineering College
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Event configuration
CREATE TABLE IF NOT EXISTS public.event_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name TEXT NOT NULL DEFAULT 'CyRA CTF 1.0',
  event_year INTEGER NOT NULL DEFAULT 2027 CHECK (event_year = 2027),
  registration_open BOOLEAN NOT NULL DEFAULT true,
  registration_closes_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-05T23:59:59+05:30',
  qualifiers_start_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-09T18:00:00+05:30',
  qualifiers_end_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-10T18:00:00+05:30',
  finals_start_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-23T10:00:00+05:30',
  finals_end_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-23T18:00:00+05:30',
  award_ceremony_start_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-23T18:00:00+05:30',
  award_ceremony_end_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-23T19:00:00+05:30',
  award_venue TEXT NOT NULL DEFAULT 'Convention Center',
  min_team_size INTEGER NOT NULL DEFAULT 1 CHECK (min_team_size >= 1),
  max_team_size INTEGER NOT NULL DEFAULT 4 CHECK (max_team_size >= min_team_size AND max_team_size <= 4),
  fee_per_participant_inr INTEGER NOT NULL DEFAULT 250 CHECK (fee_per_participant_inr = 250),
  payment_qr_path TEXT NOT NULL DEFAULT '/payment_qr.jpeg',
  payment_upi_id TEXT DEFAULT 'cyra-ctf@upi',
  payment_instructions TEXT DEFAULT 'Scan the QR code, complete the exact fee payment, and upload the transaction ID and screenshot.',
  ctf_platform_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Admin users mapped to Supabase Auth
CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin', 'reviewer')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Registered teams
CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_reference TEXT NOT NULL UNIQUE,
  team_name TEXT NOT NULL,
  team_category TEXT NOT NULL CHECK (team_category IN ('internal', 'external')),
  team_size INTEGER NOT NULL CHECK (team_size BETWEEN 1 AND 4),
  college_name TEXT NOT NULL,
  leader_participant_id UUID,
  leader_name TEXT NOT NULL,
  leader_email TEXT NOT NULL,
  leader_phone TEXT NOT NULL,
  transaction_id TEXT NOT NULL UNIQUE,
  expected_amount_inr INTEGER NOT NULL CHECK (expected_amount_inr = team_size * 250),
  payment_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (payment_status IN ('pending_verification', 'approved', 'rejected')),
  registration_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (registration_status IN ('pending_verification', 'approved', 'rejected')),
  review_notes TEXT,
  reviewed_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_teams_category ON public.teams (team_category);
CREATE INDEX IF NOT EXISTS idx_teams_payment_status ON public.teams (payment_status);
CREATE INDEX IF NOT EXISTS idx_teams_registration_status ON public.teams (registration_status);
CREATE INDEX IF NOT EXISTS idx_teams_created_at ON public.teams (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_name_ci ON public.teams (lower(team_name));

-- 4. Participants belonging to teams
CREATE TABLE IF NOT EXISTS public.participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  ctf_username TEXT NOT NULL,
  college_name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  email TEXT NOT NULL,
  college_id_path TEXT NOT NULL,
  is_leader BOOLEAN NOT NULL DEFAULT false,
  participant_order INTEGER NOT NULL CHECK (participant_order BETWEEN 1 AND 4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (team_id, participant_order)
);

-- Enforce unique CTF usernames and emails across registrations (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_ctf_username_ci ON public.participants (lower(ctf_username));
CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_email_ci ON public.participants (lower(email));
CREATE INDEX IF NOT EXISTS idx_participants_team_id ON public.participants (team_id);

ALTER TABLE public.teams
  DROP CONSTRAINT IF EXISTS fk_teams_leader_participant;

ALTER TABLE public.teams
  ADD CONSTRAINT fk_teams_leader_participant
  FOREIGN KEY (leader_participant_id)
  REFERENCES public.participants(id)
  ON DELETE SET NULL
  DEFERRABLE INITIALLY DEFERRED;

-- 5. Payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL UNIQUE REFERENCES public.teams(id) ON DELETE CASCADE,
  transaction_id TEXT NOT NULL UNIQUE,
  amount_inr INTEGER NOT NULL CHECK (amount_inr IN (250, 500, 750, 1000)),
  screenshot_path TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (verification_status IN ('pending_verification', 'approved', 'rejected')),
  verification_notes TEXT,
  verified_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments (verification_status);

-- 6. CTF Credentials (encrypted passwords stored ONLY here; column-level access restricted in 0002)
CREATE TABLE IF NOT EXISTS public.ctf_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL UNIQUE REFERENCES public.participants(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  platform_username TEXT NOT NULL UNIQUE,
  encrypted_password TEXT NOT NULL,
  encryption_key_version TEXT NOT NULL DEFAULT 'v1',
  credential_status TEXT NOT NULL DEFAULT 'credentials_generated' CHECK (credential_status IN ('pending', 'credentials_generated')),
  email_delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_delivery_status IN ('pending', 'email_sent', 'email_failed')),
  platform_provisioning_status TEXT NOT NULL DEFAULT 'platform_account_pending' CHECK (platform_provisioning_status IN ('platform_account_pending', 'platform_account_provisioned')),
  email_attempts INTEGER NOT NULL DEFAULT 0,
  resend_message_id TEXT,
  last_email_error TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  email_sent_at TIMESTAMPTZ,
  provisioned_at TIMESTAMPTZ,
  provisioned_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ctf_credentials_team_id ON public.ctf_credentials (team_id);
CREATE INDEX IF NOT EXISTS idx_ctf_credentials_email_status ON public.ctf_credentials (email_delivery_status);
CREATE INDEX IF NOT EXISTS idx_ctf_credentials_provisioning_status ON public.ctf_credentials (platform_provisioning_status);

-- 7. Internal awards
CREATE TABLE IF NOT EXISTS public.internal_awards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  award_title TEXT NOT NULL,
  award_description TEXT,
  rank_position INTEGER CHECK (rank_position IS NULL OR rank_position > 0),
  prize_details TEXT,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  participant_id UUID REFERENCES public.participants(id) ON DELETE SET NULL,
  awarded_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Registration & payment audit history
CREATE TABLE IF NOT EXISTS public.registration_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  notes TEXT,
  actor_id UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  actor_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_registration_history_team_id ON public.registration_history (team_id, created_at DESC);

-- 9. Credential export audit logs
CREATE TABLE IF NOT EXISTS public.credential_export_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exported_by UUID NOT NULL REFERENCES public.admin_users(id) ON DELETE CASCADE,
  exporter_email TEXT NOT NULL,
  export_reason TEXT NOT NULL,
  record_count INTEGER NOT NULL CHECK (record_count >= 0),
  filter_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_credential_export_logs_created_at ON public.credential_export_audit_logs (created_at DESC);
