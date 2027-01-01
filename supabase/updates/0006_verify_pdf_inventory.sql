begin read only;
select 'inventory RLS' as name,relrowsecurity as ok from pg_class where oid='cyra_private.pdf_drive_ids'::regclass
union all select 'no direct grants',not exists(
 select from unnest(array['anon','authenticated','service_role']) r where
 has_table_privilege(r,'cyra_private.pdf_drive_ids','select,insert,update,delete,truncate')
 or has_any_column_privilege(r,'cyra_private.pdf_drive_ids','select,insert,update')
 or has_function_privilege(r,'cyra_private.import_pdf_ids(text,text[])','execute'))
union all select 'service only',bool_and(has_function_privilege('service_role',f,'execute')
 and not has_function_privilege('anon',f,'execute') and not has_function_privilege('authenticated',f,'execute'))
 from unnest(array['public.pdf_begin_bound(text,text,integer,text,integer)','public.pdf_unused_count(text)',
 'public.pdf_claim_issuance(text)']) f
union all select 'no reusable bindings',not exists(select from cyra_private.pdf_drive_ids i
 join public.pdf_orders o on i.file_id=o.reserved_id where i.consumed_at is null or i.target<>o.storage_target)
union all select 'closed release',count(*)=1 and bool_and(not registration_open and not outgoing_emails_enabled)
 from public.event_config;
rollback;
