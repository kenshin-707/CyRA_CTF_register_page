-- Read-only verification queries for supabase/updates/0010_payment_and_team_credentials.sql
select 'team_credentials table exists' as check_name,
       to_regclass('public.team_credentials') is not null as ok
union all
select 'team_credentials RLS enabled',
       coalesce((select relrowsecurity from pg_class where oid = 'public.team_credentials'::regclass), false)
union all
select 'team_credentials immutable trigger',
       exists(select 1 from pg_trigger where tgrelid = 'public.team_credentials'::regclass
              and tgname = 'team_credentials_immutable' and tgenabled = 'O')
union all
select 'ctf_credentials secret immutable trigger',
       exists(select 1 from pg_trigger where tgrelid = 'public.ctf_credentials'::regclass
              and tgname = 'ctf_credentials_secret_immutable' and tgenabled = 'O')
union all
select 'payment_session_attempts table exists',
       to_regclass('public.payment_session_attempts') is not null
union all
select 'service cannot directly insert team_credentials',
       not has_table_privilege('service_role', 'public.team_credentials', 'INSERT')
union all
select 'service cannot directly update pdf_orders.payment_status',
       not has_column_privilege('service_role', 'public.pdf_orders', 'payment_status', 'UPDATE')
union all
select 'anon cannot execute pdf_finish_atomic',
       not has_function_privilege('anon', 'public.pdf_finish_atomic(text,jsonb,jsonb)', 'EXECUTE')
union all
select 'anon cannot execute pdf_record_payment_v2',
       not has_function_privilege('anon', 'public.pdf_record_payment_v2(text,text,text,integer,text,text,text,text)', 'EXECUTE')
union all
select 'service can execute pdf_finish_atomic',
       has_function_privilege('service_role', 'public.pdf_finish_atomic(text,jsonb,jsonb)', 'EXECUTE')
union all
select 'event fee remains 200',
       exists(select 1 from public.event_config where fee_per_participant_inr = 200);
