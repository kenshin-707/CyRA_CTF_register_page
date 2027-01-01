-- Only after the session migration and acceptance of the cookie-only application.
begin;
revoke select on public.admin_users,public.teams,public.participants,public.registration_history,
 public.credential_export_audit_logs from authenticated;
revoke select on public.event_config from anon,authenticated;
revoke execute on function public.cyra_set_active(uuid,boolean) from authenticated;
-- Preserve policies and backend grants. No registration or email changes.
notify pgrst,'reload schema';
commit;
