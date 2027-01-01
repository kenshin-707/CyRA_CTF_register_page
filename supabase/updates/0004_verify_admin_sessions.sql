-- Run after the application and 0003 cutover. No session data is returned.
begin read only;
select 'private RLS' as check_name, count(*)=2 and bool_and(relrowsecurity) as ok
from pg_class where oid in ('cyra_private.admin_sessions'::regclass,'cyra_private.auth_limits'::regclass)
union all select 'no direct storage privileges',not exists(
 select from unnest(array['anon','authenticated','service_role']) r,
 unnest(array['cyra_private.admin_sessions','cyra_private.auth_limits']) t
 where has_any_column_privilege(r,t,'SELECT,INSERT,UPDATE') or has_table_privilege(r,t,'DELETE,TRUNCATE'))
union all select 'service-only session function',
 has_function_privilege('service_role','public.cyra_admin_session(text,text,jsonb)','EXECUTE')
 and not has_function_privilege('anon','public.cyra_admin_session(text,text,jsonb)','EXECUTE')
 and not has_function_privilege('authenticated','public.cyra_admin_session(text,text,jsonb)','EXECUTE')
union all select 'role change revocation',exists(select from pg_trigger where tgrelid='public.admin_users'::regclass and tgname='admin_sessions_changed' and tgenabled='O')
union all select 'no direct browser data reads',not exists(
 select from unnest(array['anon','authenticated']) r,
 unnest(array['event_config','teams','participants','admin_users','registration_history','credential_export_audit_logs','ctf_credentials','email_queue','pdf_orders']) t
 where has_any_column_privilege(r,'public.'||t,'SELECT'))
union all select 'legacy activation disabled',not has_function_privilege('authenticated','public.cyra_set_active(uuid,boolean)','EXECUTE')
union all select 'closed release',count(*)=1 and bool_and(not registration_open and not outgoing_emails_enabled) from public.event_config;
rollback;
