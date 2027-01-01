-- Run once as owner after pausing any previous worker. No email is enabled.
begin;
set local lock_timeout='5s';
lock table public.email_queue in access exclusive mode;
do $$ begin
 if exists(select from public.event_config where outgoing_emails_enabled)
 or exists(select from public.email_queue where status='processing' or (status<>'sent' and attempts>0))
 then raise exception 'Pause delivery and reconcile historical attempts first'; end if;
end $$;
alter table public.email_queue drop constraint email_queue_status_check,
 add constraint email_queue_status_check check(status in ('queued','processing','sent','failed','deferred','uncertain')),
 add column claim_token uuid;
revoke execute on function public.claim_daily_email_batch(integer,integer) from public,anon,authenticated,service_role;
revoke update(status,scheduled_for,last_error,resend_message_id,sent_at) on public.email_queue from service_role;

create or replace function cyra_private.mail_guard() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 if not ((old.status in ('queued','deferred') and new.status in ('processing','deferred')) or
   (old.status='processing' and new.status in ('queued','deferred','uncertain','failed','sent')) or
   (old.status='uncertain' and new.status='sent') or
   (old.status='failed' and new.status='queued')) or (new.status='sent')<>(new.sent_at is not null)
   or (new.status='processing')<>(new.claim_token is not null)
 then raise exception 'Invalid delivery transition'; end if;
 return new;
end $$;

create or replace function public.get_email_queue_summary(p_daily_limit integer default 95)
returns jsonb language sql security definer set search_path=pg_catalog,pg_temp as $$
 with counts as (select count(*) filter(where status='queued') queued,
 count(*) filter(where status='processing') processing,
 count(*) filter(where status='sent') total_sent,
 count(*) filter(where status='sent' and sent_at>now()-interval '24 hours') sent_today,
 count(*) filter(where status='failed') failed,
 count(*) filter(where status='deferred') deferred,
 count(*) filter(where status='uncertain') uncertain,
 count(*) filter(where status='uncertain' and updated_at>now()-interval '24 hours') held,
 greatest(0,least(95,p_daily_limit)) daily_limit from public.email_queue)
 select (to_jsonb(c)-'held') || jsonb_build_object('remaining_today',
 greatest(0,daily_limit-sent_today-processing-held)) from counts c
$$;

create function public.claim_confirmation(p_limit integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare q public.email_queue; cfg public.event_config; result jsonb;
begin
 perform pg_advisory_xact_lock(hashtext('cyra_confirmation_mail'));
 select * into strict cfg from public.event_config;
 if not cfg.outgoing_emails_enabled or p_limit is null or p_limit not between 1 and 95 then return null; end if;
 update public.email_queue set status='uncertain', claim_token=null,last_error='Interrupted worker. Verify before further action.'
 where status='processing' and updated_at<now()-interval '5 minutes';
 if (public.get_email_queue_summary(p_limit)->>'remaining_today')::int=0 then
   update public.email_queue set status='deferred',scheduled_for=now()+interval '15 minutes',last_error='Quota reserved'
   where status in ('queued','deferred') and scheduled_for<=now();
   return null;
 end if;
 select * into q from public.email_queue where status in ('queued','deferred') and scheduled_for<=now()
 and attempts<5 order by created_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 update public.email_queue set status='processing',claim_token=gen_random_uuid(),attempts=attempts+1
 where id=q.id returning * into q;
 select jsonb_build_object('team_name',t.team_name,'registration_reference',t.registration_reference,
 'to',t.leader_email,'size',t.team_size,'names',(select jsonb_agg(p.full_name order by p.participant_order)
 from public.participants p where p.team_id=t.id)) into result
 from public.teams t join public.pdf_orders o on o.team_id=t.id
 where t.id=q.team_id and t.registration_status='approved' and t.payment_status='approved'
 and o.completed_at is not null and o.paid_at is not null and t.leader_email=q.recipient_email;
 return jsonb_build_object('id',q.id,'token',q.claim_token,'key',q.idempotency_key,'team',result,'event',to_jsonb(cfg));
end $$;

create function public.finish_confirmation(p_id uuid,p_token uuid,p_result text)
returns text language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare final text;
begin
 if p_result is null or p_result not in ('sent','retry','deferred','uncertain') then raise exception 'Invalid result'; end if;
 update public.email_queue set
 status=case when p_result='retry' then case when attempts>=5 then 'failed' else 'queued' end else p_result end,
 claim_token=null,attempts=attempts-case when p_result='deferred' then 1 else 0 end,
 sent_at=case when p_result='sent' then now() end,
 scheduled_for=case when p_result='retry' then now()+interval '5 minutes'*power(2,attempts-1)
 when p_result='deferred' then now()+interval '15 minutes' else scheduled_for end,
 last_error=case p_result when 'retry' then 'Not dispatched. Check configuration or relay availability.'
 when 'uncertain' then 'Unconfirmed. Do not resend.' when 'deferred' then 'Quota exhausted' end
 where id=p_id and claim_token=p_token and status='processing' returning status into strict final;
 if final='deferred' then
  update public.email_queue set status='deferred',scheduled_for=now()+interval '15 minutes',last_error='Quota exhausted'
  where status in ('queued','deferred') and scheduled_for<=now();
 end if;
 return final;
end $$;

create function public.retry_confirmations() returns integer language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare n int;
begin
 update public.email_queue set status='queued',attempts=0,scheduled_for=now(),last_error=null where status='failed';
 get diagnostics n=row_count;
 return n;
end $$;

-- Status lookup is read-only at the relay. Only a signed positive receipt can resolve uncertainty.
create function public.confirm_receipt(p_id uuid) returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 update public.email_queue set status='sent',sent_at=now(),last_error=null where id=p_id and status='uncertain';
 return found;
end $$;
do $$ declare f regprocedure; begin
 foreach f in array array['public.claim_confirmation(integer)','public.finish_confirmation(uuid,uuid,text)',
 'public.retry_confirmations()','public.confirm_receipt(uuid)','public.get_email_queue_summary(integer)']::regprocedure[] loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
commit;
