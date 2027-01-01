-- Existing fresh installation only. Run once after reviewing the preflight.
begin;
set local search_path=pg_catalog,public,pg_temp;
set local lock_timeout='5s';
set local timezone='Asia/Kolkata';
alter table public.event_config add column registration_opens_at timestamptz;

-- Retain deployed timestamps if no corresponding display edit exists.
-- The only missing timestamp has the former SQL opening as its bootstrap.
do $$
declare c public.event_config; e jsonb; d date; a timestamptz; b timestamptz;
begin
 select * into strict c from public.event_config for update;
 c.registration_opens_at:='2026-12-15 00:00 Asia/Kolkata';
 if c.timeline_events is not null and jsonb_array_length(c.timeline_events)>0 then
  if jsonb_array_length(c.timeline_events)<>6 or
   (select count(distinct item->>'key') from jsonb_array_elements(c.timeline_events) item)<>6 then
   raise exception 'Review missing or duplicate milestone keys';
  end if;
  for e in select * from jsonb_array_elements(c.timeline_events) loop
   d:=(e->>'date')::date;
   if d is null then raise exception 'Missing date'; end if;
   a:=(d+coalesce(nullif(e->>'start_time','')::time,case e->>'key'
     when 'registration_opens' then time '00:00'
     when 'registration_closes' then c.registration_closes_at::time
     when 'online_qualifiers_start' then c.qualifiers_start_at::time
     when 'online_qualifiers_end' then c.qualifiers_end_at::time
     when 'offline_finals' then c.finals_start_at::time
     when 'award_ceremony' then c.award_ceremony_start_at::time end)) at time zone 'Asia/Kolkata';
   b:=(d+nullif(e->>'end_time','')::time) at time zone 'Asia/Kolkata';
   case e->>'key'
    when 'registration_opens' then c.registration_opens_at:=a;
    when 'registration_closes' then c.registration_closes_at:=date_trunc('minute',a)+interval '59 seconds';
    when 'online_qualifiers_start' then c.qualifiers_start_at:=a;
    when 'online_qualifiers_end' then c.qualifiers_end_at:=a;
    when 'offline_finals' then c.finals_start_at:=a; c.finals_end_at:=coalesce(b,d+c.finals_end_at::time);
    when 'award_ceremony' then c.award_ceremony_start_at:=a; c.award_ceremony_end_at:=coalesce(b,d+c.award_ceremony_end_at::time);
    else raise exception 'Unknown milestone';
   end case;
  end loop;
 end if;
 update public.event_config set registration_opens_at=c.registration_opens_at,
 registration_closes_at=c.registration_closes_at,qualifiers_start_at=c.qualifiers_start_at,
 qualifiers_end_at=c.qualifiers_end_at,finals_start_at=c.finals_start_at,finals_end_at=c.finals_end_at,
 award_ceremony_start_at=c.award_ceremony_start_at,award_ceremony_end_at=c.award_ceremony_end_at,
 timeline_events=(select jsonb_agg(item-'date'-'start_time'-'end_time' order by idx)
   from jsonb_array_elements(c.timeline_events) with ordinality as e2(item,idx)),
 timeline_updated_at=now() where id=c.id;
end $$;

alter table public.event_config
 alter column registration_opens_at set not null,
 alter column registration_closes_at drop default,
 alter column qualifiers_start_at drop default, alter column qualifiers_end_at drop default,
 alter column finals_start_at drop default, alter column finals_end_at drop default,
 alter column award_ceremony_start_at drop default, alter column award_ceremony_end_at drop default,
 add constraint schedule_order check (
 registration_opens_at < registration_closes_at and registration_closes_at < qualifiers_start_at
 and qualifiers_start_at < qualifiers_end_at and qualifiers_end_at < finals_start_at
 and finals_start_at < finals_end_at and finals_end_at <= award_ceremony_start_at
 and award_ceremony_start_at < award_ceremony_end_at
 and (finals_start_at at time zone 'Asia/Kolkata')::date=(finals_end_at at time zone 'Asia/Kolkata')::date
 and (award_ceremony_start_at at time zone 'Asia/Kolkata')::date=(award_ceremony_end_at at time zone 'Asia/Kolkata')::date),
 add constraint timeline_metadata_only check (
 jsonb_typeof(timeline_events)='array' and not jsonb_path_exists(timeline_events,
 '$[*] ? (exists(@.date) || exists(@.start_time) || exists(@.end_time))'));

-- Keep the fresh admission signature and existing grants.
create or replace function public.pdf_admit(p_hash text,p_input jsonb,p_target text) returns uuid
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 cfg event_config; ref text; tid uuid; m jsonb; roster jsonb:=p_input->'participants';
 n int:=jsonb_array_length(roster); tx text:='CYRA-'||gen_random_uuid();
 internal boolean:=p_input->>'teamCategory'='internal'; host constant text:='Sree Sakthi Engineering College';
begin
 perform pg_advisory_xact_lock(hashtext('cyra_registration_admission'));
 select team_id into tid from pdf_orders where session_hash=p_hash;
 if found then return tid; end if;
 select * into strict cfg from event_config for update;
 -- Existing final-team rule: admit one whole team if the prior count is below 2000.
 if not cfg.registration_open or cfg.closure_reason <> 'open' or clock_timestamp()<cfg.registration_opens_at
   or clock_timestamp()>cfg.registration_closes_at
   or (select coalesce(sum(team_size),0) from teams)>=2000 then raise exception 'Registration closed'; end if;
 if n is null or n not between cfg.min_team_size and cfg.max_team_size
   or p_input->'acceptedTermsAndPrivacy' is distinct from 'true'::jsonb
   or exists(select from jsonb_array_elements(roster) with ordinality a(v,i)
     where v->'is_leader' is distinct from to_jsonb(i=1))
   or exists(select from (select p_input->>'collegeName' as name union all
       select v->>'college_name' from jsonb_array_elements(roster) a(v)) c
     where name is null or length(btrim(name)) not between 3 and 200
       or (internal and name<>host)
       or (not internal and regexp_replace(lower(name),'[^a-z]+',' ','g') ~ 'sree sakthi (engineering college|college of engineering)'))
 then raise exception 'Invalid registration'; end if;
 -- Serialize short reference allocation under the admission lock.
 loop
   ref:='CYRA-2027-'||upper(left(gen_random_uuid()::text,6));
   exit when not exists(select from teams where registration_reference=ref);
 end loop;
 m:=roster->0;
 insert into teams(registration_reference,team_name,team_category,team_size,college_name,
   leader_name,leader_email,leader_phone,transaction_id,expected_amount_inr,terms_accepted,privacy_policy_accepted)
 values(ref,btrim(p_input->>'teamName'),p_input->>'teamCategory',
   n,p_input->>'collegeName',m->>'full_name',lower(btrim(m->>'email')),m->>'phone_number',tx,n*cfg.fee_per_participant_inr,true,true)
 returning id into tid;
 insert into participants(team_id,full_name,ctf_username,college_name,phone_number,email,is_leader,participant_order)
 select tid,v->>'full_name',btrim(v->>'ctf_username'),v->>'college_name',v->>'phone_number',
   lower(btrim(v->>'email')),i=1,i from jsonb_array_elements(roster) with ordinality a(v,i);
 update teams set leader_participant_id=(select id from participants where team_id=tid and is_leader) where id=tid;
 insert into pdf_orders(team_id,session_hash,reference,amount,storage_target)
 values(tid,p_hash,tx,n*cfg.fee_per_participant_inr,p_target);
 insert into registration_history(team_id,action,new_status) values(tid,'admitted','pending_verification');
 return tid;
end $$;
notify pgrst, 'reload schema';
commit;
