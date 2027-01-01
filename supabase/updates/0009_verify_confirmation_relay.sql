-- Read only. Run after 0008 while paused.
with required(sig) as (values ('public.claim_confirmation(integer)'),
 ('public.finish_confirmation(uuid,uuid,text)'),('public.retry_confirmations()'),
 ('public.confirm_receipt(uuid)'),('public.get_email_queue_summary(integer)'))
select sig as item,coalesce(p.prosecdef and 'search_path=pg_catalog, pg_temp'=any(p.proconfig)
  and has_function_privilege('service_role',p.oid,'execute')
  and not has_function_privilege('anon',p.oid,'execute')
  and not has_function_privilege('authenticated',p.oid,'execute'),false) as ok
from required left join pg_proc p on p.oid=to_regprocedure(sig)
union all select 'old claim inaccessible',not has_function_privilege('service_role',
 'public.claim_daily_email_batch(integer,integer)','execute')
union all select 'fenced writes',not has_any_column_privilege('service_role','public.email_queue','UPDATE,INSERT')
 and not has_table_privilege('service_role','public.email_queue','DELETE')
union all select 'queue private',relrowsecurity
 and not has_any_column_privilege('anon',oid,'SELECT,UPDATE,INSERT')
 and not has_any_column_privilege('authenticated',oid,'SELECT,UPDATE,INSERT')
 from pg_class where oid='public.email_queue'::regclass
union all select 'paused',count(*)=1 and bool_and(not outgoing_emails_enabled) from public.event_config
union all select 'quota and statuses', (s->>'daily_limit')::integer=95
 and s ?& array['deferred','uncertain','processing','queued','failed','total_sent']
 from (select public.get_email_queue_summary(100) s) x;
