-- ============================================================================
-- CyRA CTF 1.0 — Explicit Schema & Role Grants (Supabase PostgREST Roles)
-- Safe to run multiple times; RLS policies in 0002/0005/0006 enforce access control.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Backend service_role full access
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Public read of event_config (RLS allows SELECT for anon & authenticated)
GRANT SELECT ON public.event_config TO anon, authenticated;

-- Admin portal access for authenticated users (strictly gated by RLS is_admin() / has_admin_role())
GRANT SELECT, UPDATE ON public.event_config TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_users TO authenticated;
GRANT SELECT, UPDATE ON public.teams TO authenticated;
GRANT SELECT ON public.participants TO authenticated;
GRANT SELECT, UPDATE ON public.payments TO authenticated;
GRANT SELECT, UPDATE ON public.registration_documents TO authenticated;
GRANT SELECT, INSERT ON public.registration_history TO authenticated;
GRANT SELECT ON public.email_queue TO authenticated;
GRANT SELECT ON public.credential_export_audit_logs TO authenticated;
GRANT SELECT ON public.admin_audit_logs TO authenticated;

-- Credentials table: grant SELECT/UPDATE to authenticated, then enforce zero-plaintext column revoke
GRANT SELECT, UPDATE ON public.ctf_credentials TO authenticated;
REVOKE SELECT (encrypted_password) ON public.ctf_credentials FROM anon, authenticated;

-- RPC grants
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_admin_role(TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_registration_availability(TEXT, TEXT[], TEXT[], TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_team(UUID, TEXT, TEXT, TEXT) TO authenticated;
