-- SELECT only. All checks should be true immediately after bootstrap.
with tables(obj) as (values ('public.admin_users'),('public.event_config'),('public.teams'),
 ('public.participants'),('public.pdf_orders'),('public.payment_events'),('public.ctf_credentials'),
 ('public.email_queue'),('public.registration_history'),('public.admin_audit_logs'),
 ('public.credential_export_audit_logs'),('cyra_private.permits')),
routines(sig) as (values ('public.pdf_admit(text,jsonb,text)'),
 ('public.pdf_record_payment(text,text,text,integer,text,text)'),
 ('public.pdf_transfer(text,text,integer,uuid,text)'),('public.pdf_bind_storage(text,uuid,text,text,text,integer)'),
 ('public.pdf_reconcile_storage(text,timestamptz,text,text,text,integer)'),('public.pdf_finish(text,jsonb)'),
 ('public.check_registration_availability(text,text[],text[])'),('public.get_admin_dashboard_summary()'),
 ('public.get_email_queue_summary(integer)'),('public.claim_daily_email_batch(integer,integer)'))
select obj as item,coalesce(c.relrowsecurity and c.relkind='r' and not exists(
 select from pg_roles r where r.rolname in ('anon','authenticated') and (
 has_any_column_privilege(r.oid,c.oid,'INSERT,UPDATE') or has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE')
 or (has_any_column_privilege(r.oid,c.oid,'SELECT') and obj<>'public.event_config'
   and not (obj in ('public.admin_users','public.teams','public.participants','public.registration_history','public.credential_export_audit_logs') and r.rolname='authenticated')))),false) as ok
from tables left join pg_class c on c.oid=to_regclass(obj)
union all select sig,coalesce(p.prosecdef and 'search_path=pg_catalog, public, pg_temp'=any(p.proconfig)
 and has_function_privilege('service_role',p.oid,'execute')
 and not has_function_privilege('anon',p.oid,'execute')
 and not has_function_privilege('authenticated',p.oid,'execute'),false)
from routines left join pg_proc p on p.oid=to_regprocedure(sig)
union all select 'admin access RPC',has_function_privilege('authenticated','public.cyra_set_active(uuid,boolean)','EXECUTE')
 and not has_function_privilege('anon','public.cyra_set_active(uuid,boolean)','EXECUTE')
union all select 'expected policy inventory',count(*)=7 and bool_and(polcmd='r') from pg_policy
 where polrelid in (select to_regclass(obj) from tables)
union all select 'read-only roster access',not has_any_column_privilege('authenticated','public.teams','UPDATE')
 and not has_any_column_privilege('service_role','public.teams','UPDATE')
union all select 'service restrictions',not has_any_column_privilege('service_role','public.ctf_credentials','INSERT')
 and not has_column_privilege('service_role','public.ctf_credentials','encrypted_password','UPDATE')
 and not has_column_privilege('service_role','public.pdf_orders','reserved_id','UPDATE')
 and not has_any_column_privilege('service_role','public.payment_events','INSERT,UPDATE')
 and not has_any_column_privilege('service_role','public.email_queue','INSERT')
union all select 'no simulator',not exists(select from pg_proc where pronamespace='public'::regnamespace
 and proname in ('pdf_start','pdf_settle_local'))
union all select 'initial event',count(*)=1 and bool_and(not registration_open and not outgoing_emails_enabled
 and fee_per_participant_inr=200 and min_team_size=1 and max_team_size=4) from public.event_config
union all select 'confirmed active owner',exists(select from public.admin_users a join auth.users u using(id)
 where a.role='super_admin' and a.is_active and lower(a.email)=lower(u.email) and u.email_confirmed_at is not null)
union all select 'identity guard',exists(select from pg_trigger where tgrelid='public.pdf_orders'::regclass
 and tgname='pdf_identity' and tgenabled='O')
union all select 'service cannot mark paid',not has_column_privilege('service_role','public.pdf_orders','paid_at','UPDATE')
union all select 'private permits',not has_schema_privilege('service_role','cyra_private','USAGE')
union all select 'service bypasses RLS',rolbypassrls from pg_roles where rolname='service_role'
order by 1;
