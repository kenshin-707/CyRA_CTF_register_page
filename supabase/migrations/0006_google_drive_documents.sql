-- ============================================================================
-- CyRA CTF 1.0 — Google Drive Document Metadata (via Apps Script) & Audit Trail
-- ============================================================================

-- 1. Extend public.teams with reliable upload lifecycle & idempotency tracking
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS upload_status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (upload_status IN ('pending', 'uploading', 'upload_failed', 'submitted', 'payment_pending', 'payment_verified')),
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS drive_folder_id TEXT;

CREATE INDEX IF NOT EXISTS idx_teams_upload_status ON public.teams (upload_status);

-- 2. Private Google Drive document metadata table (no public URLs stored)
CREATE TABLE IF NOT EXISTS public.registration_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_reference TEXT NOT NULL,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  participant_id UUID REFERENCES public.participants(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type IN ('college_id', 'payment_proof', 'additional_document')),
  original_file_name TEXT NOT NULL,
  storage_file_name TEXT NOT NULL,
  drive_file_id TEXT UNIQUE,
  drive_parent_folder_id TEXT,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size >= 0),
  upload_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (upload_status IN ('pending', 'uploading', 'upload_failed', 'uploaded', 'replaced')),
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'verified', 'rejected')),
  idempotency_key TEXT NOT NULL UNIQUE,
  notes TEXT,
  last_error TEXT,
  replaced_by UUID REFERENCES public.registration_documents(id) ON DELETE SET NULL,
  archived_drive_file_id TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reg_docs_team_id ON public.registration_documents (team_id);
CREATE INDEX IF NOT EXISTS idx_reg_docs_participant_id ON public.registration_documents (participant_id);
CREATE INDEX IF NOT EXISTS idx_reg_docs_type ON public.registration_documents (document_type);
CREATE INDEX IF NOT EXISTS idx_reg_docs_upload_status ON public.registration_documents (upload_status);
CREATE INDEX IF NOT EXISTS idx_reg_docs_verification_status ON public.registration_documents (verification_status);

DROP TRIGGER IF EXISTS trg_registration_documents_updated_at ON public.registration_documents;
CREATE TRIGGER trg_registration_documents_updated_at
  BEFORE UPDATE ON public.registration_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.registration_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read registration documents" ON public.registration_documents;
CREATE POLICY "Admins can read registration documents"
  ON public.registration_documents FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update registration documents" ON public.registration_documents;
CREATE POLICY "Admins can update registration documents"
  ON public.registration_documents FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3. General Admin Audit Logs (reviews, document actions, credential events, config updates)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at ON public.admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action ON public.admin_audit_logs (action);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can read audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can read audit logs"
  ON public.admin_audit_logs FOR SELECT
  TO authenticated
  USING (public.has_admin_role(ARRAY['super_admin', 'admin', 'reviewer']));
