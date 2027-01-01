-- Fresh project only. Install as the database owner in a single transaction.
begin;
set local search_path=pg_catalog,public,pg_temp;
revoke create on schema public from public,anon,authenticated,service_role;
create schema cyra_private;
revoke all on schema cyra_private from public,anon,authenticated,service_role;

create table public.admin_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin', 'reviewer')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
create table public.event_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name TEXT NOT NULL DEFAULT 'CyRA CTF 1.0',
  event_year INTEGER NOT NULL DEFAULT 2027 CHECK (event_year = 2027),
  registration_open BOOLEAN NOT NULL DEFAULT false,
  registration_closes_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-05T23:59:59+05:30',
  qualifiers_start_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-09T18:00:00+05:30',
  qualifiers_end_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-10T18:00:00+05:30',
  finals_start_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-23T10:00:00+05:30',
  finals_end_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-23T18:00:00+05:30',
  award_ceremony_start_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-23T18:00:00+05:30',
  award_ceremony_end_at TIMESTAMPTZ NOT NULL DEFAULT '2027-01-23T19:00:00+05:30',
  award_venue TEXT NOT NULL DEFAULT 'Seminar Hall',
  min_team_size INTEGER NOT NULL DEFAULT 1 CHECK (min_team_size >= 1),
  max_team_size INTEGER NOT NULL DEFAULT 4 CHECK (max_team_size >= min_team_size AND max_team_size <= 4),
  fee_per_participant_inr INTEGER NOT NULL DEFAULT 200 CHECK (fee_per_participant_inr = 200),
  closure_reason text not null default 'manual_closed' check(closure_reason in ('open','manual_closed','capacity_reached','deadline_reached')),
  check(registration_open=(closure_reason='open')),
  closed_at timestamptz default now(), closed_by uuid references admin_users,
  outgoing_emails_enabled boolean not null default false,
  timeline_events jsonb, timeline_updated_at timestamptz, timeline_updated_by uuid references admin_users,
  ctf_platform_url text, contact_email text, contact_phone text, discord_invite_url text,
  student_coordinator_1_name text, student_coordinator_1_phone text, student_coordinator_1_email text,
  student_coordinator_2_name text, student_coordinator_2_phone text, student_coordinator_2_email text,
  staff_coordinator_name text, staff_coordinator_phone text, staff_coordinator_email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index one_event on event_config ((true));

-- transaction_id is a server-generated merchant order reference.
create table public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_reference TEXT NOT NULL UNIQUE CHECK(registration_reference ~ '^CYRA-2027-[0-9A-F]{6}$'),
  team_name TEXT NOT NULL,
  team_category TEXT NOT NULL CHECK (team_category IN ('internal', 'external')),
  team_size INTEGER NOT NULL CHECK (team_size BETWEEN 1 AND 4),
  college_name TEXT NOT NULL,
  leader_participant_id UUID,
  leader_name TEXT NOT NULL,
  leader_email TEXT NOT NULL,
  leader_phone TEXT NOT NULL,
  transaction_id TEXT NOT NULL UNIQUE,
  expected_amount_inr INTEGER NOT NULL CHECK (expected_amount_inr = team_size * 200),
  payment_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (payment_status IN ('pending_verification', 'approved', 'rejected')),
  registration_status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (registration_status IN ('pending_verification', 'approved', 'rejected')),
  upload_status text not null default 'payment_pending' check(upload_status in ('payment_pending','payment_verified')),
  check((payment_status='approved')=(upload_status='payment_verified')),
  check(registration_status<>'approved' or payment_status='approved'),
  check(length(btrim(team_name)) between 2 and 120),
  terms_accepted boolean not null check(terms_accepted),
  privacy_policy_accepted boolean not null check(privacy_policy_accepted),
  policy_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index teams_name on teams(lower(btrim(team_name)));
create index teams_recent on teams(created_at desc);
create index teams_category on teams(team_category,created_at desc);
create index teams_status on teams(payment_status,registration_status);
create table public.participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id),
  full_name TEXT NOT NULL,
  ctf_username TEXT NOT NULL,
  college_name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  email TEXT NOT NULL,
  check(is_leader=(participant_order=1)),
  check(ctf_username ~ '^[a-zA-Z0-9_-]{3,32}$'),
  check(email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  check(phone_number ~ '^[+]91[0-9]{10}$'),
  check(length(btrim(full_name)) between 2 and 120),
  is_leader BOOLEAN NOT NULL DEFAULT false,
  participant_order INTEGER NOT NULL CHECK (participant_order BETWEEN 1 AND 4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (team_id, participant_order)
);

create unique index participant_username on participants(lower(btrim(ctf_username)));
create unique index participant_email on participants(lower(btrim(email)));
alter table teams add foreign key(leader_participant_id) references participants(id);

create table public.ctf_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL UNIQUE REFERENCES public.participants(id),
  team_id UUID NOT NULL REFERENCES public.teams(id),
  platform_username TEXT NOT NULL UNIQUE,
  encrypted_password TEXT NOT NULL,
  encryption_key_version TEXT NOT NULL DEFAULT 'v1',
  credential_status TEXT NOT NULL DEFAULT 'credentials_generated' CHECK (credential_status IN ('pending', 'credentials_generated')),
  email_delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_delivery_status IN ('pending', 'email_sent', 'email_failed')),
  platform_provisioning_status TEXT NOT NULL DEFAULT 'platform_account_pending' CHECK (platform_provisioning_status IN ('platform_account_pending', 'platform_account_provisioned')),
  email_attempts INTEGER NOT NULL DEFAULT 0,
  check(encryption_key_version ~ '^[a-zA-Z0-9_-]+$' and split_part(encrypted_password,':',1)=encryption_key_version
    and encrypted_password ~ '^[a-zA-Z0-9_-]+:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]{27}=$'),
  last_email_error TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  email_sent_at TIMESTAMPTZ,
  provisioned_at TIMESTAMPTZ,
  provisioned_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
create table public.registration_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id),
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  notes TEXT,
  actor_id UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
  actor_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
create table public.credential_export_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exported_by UUID NOT NULL REFERENCES public.admin_users(id),
  exporter_email TEXT NOT NULL,
  export_reason TEXT NOT NULL,
  record_count INTEGER NOT NULL CHECK (record_count >= 0),
  filter_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
create table public.email_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID UNIQUE NOT NULL REFERENCES public.teams(id),
  participant_id UUID check(participant_id is null),
  email_type TEXT NOT NULL CHECK (email_type = 'registration_acknowledgement'),
  recipient_email TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  resend_message_id TEXT,
  last_error TEXT,
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
create table public.admin_audit_logs (
 id uuid primary key default gen_random_uuid(), actor_id uuid references admin_users,
 actor_email text not null, action text not null, target_type text not null, target_id text,
 details jsonb not null default '{}', ip_address text, user_agent text, created_at timestamptz not null default now()
);
create index audit_recent on admin_audit_logs(created_at desc);
create index export_recent on credential_export_audit_logs(created_at desc);
create index team_history on registration_history(team_id,created_at desc);
create index credential_team on ctf_credentials(team_id);
create index mail_due on email_queue(status,scheduled_for);
create index mail_sent on email_queue(sent_at) where status='sent';

-- One order per team. Paid orders remain resumable independently of event closure.
create table public.pdf_orders (
 team_id uuid primary key references teams, session_hash text unique not null check(session_hash ~ '^[0-9a-f]{64}$'),
 reference text unique not null, amount integer not null check(amount in (200,400,600,800)),
 provider text not null default 'college' check(provider='college'),
 created_at timestamptz not null default now(), paid_at timestamptz, completed_at timestamptz,
 storage_provider text not null default 'drive' check(storage_provider='drive'),
 storage_target text not null check(storage_target ~ '^[0-9a-f]{64}$'),
 attempted_at timestamptz, digest text check(digest ~ '^[0-9a-f]{64}$'),
 reserved_id text unique check(reserved_id ~ '^[A-Za-z0-9_-]{10,128}$'),
 storage_bytes integer check(storage_bytes between 1 and 2999999), file_id text unique,
 check(digest is null or paid_at is not null),
 check((reserved_id is null)=(storage_bytes is null)),
 check(reserved_id is null or (attempted_at is not null and digest is not null)),
 check(file_id is null or (reserved_id is not null and file_id=reserved_id)),
 check(completed_at is null or file_id is not null)
);
create index orders_recent on pdf_orders(created_at desc);
create table public.payment_events (
 event_id text primary key check(length(btrim(event_id)) between 1 and 200),
 reference text not null references pdf_orders(reference),
 provider_payment_id text not null unique check(length(btrim(provider_payment_id)) between 1 and 200),
 amount_inr integer not null, currency text not null check(currency='INR'),
 outcome text not null check(outcome in ('captured','failed')),
 received_at timestamptz not null default now()
);
create unique index one_capture on payment_events(reference) where outcome='captured';
create index payment_lookup on payment_events(reference,received_at);
create table cyra_private.permits (
 team uuid primary key references pdf_orders, token uuid unique not null default gen_random_uuid(),
 document_key text not null, ceiling integer not null check(ceiling between 1 and 10),
 expires_at timestamptz not null
);
create function cyra_private.touch() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin new.updated_at:=now(); return new; end $$;
create trigger event_touch before update on event_config for each row execute function cyra_private.touch();
create trigger team_touch before update on teams for each row execute function cyra_private.touch();
create trigger mail_touch before update on email_queue for each row execute function cyra_private.touch();

create function public.pdf_admit(p_hash text,p_input jsonb,p_target text) returns uuid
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
 if not cfg.registration_open or clock_timestamp()<'2026-12-15T00:00:00+05:30'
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

-- Only a trusted server may record a verified provider result. No HTTP endpoint
-- exists for this operation until the college authentication contract is known.
create function public.pdf_record_payment(p_reference text,p_event text,p_payment text,p_amount integer,p_currency text,p_outcome text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare o pdf_orders; prior payment_events;
begin
 select * into strict o from pdf_orders where reference=p_reference for update;
 if p_amount is distinct from o.amount or p_currency is distinct from 'INR' then raise exception 'Payment mismatch'; end if;
 select * into prior from payment_events where event_id=p_event or provider_payment_id=p_payment;
 if found then
   if (prior.reference,prior.provider_payment_id,prior.outcome) is distinct from (p_reference,p_payment,p_outcome)
     or exists(select from payment_events where event_id=p_event and provider_payment_id<>p_payment)
   then raise exception 'Conflicting event'; end if;
   return false;
 end if;
 if o.paid_at is not null then raise exception 'Already paid'; end if;
 insert into payment_events(event_id,reference,provider_payment_id,amount_inr,currency,outcome)
 values(p_event,p_reference,p_payment,p_amount,p_currency,p_outcome);
 if p_outcome='captured' then
   update pdf_orders set paid_at=now() where team_id=o.team_id;
   update teams set payment_status='approved',upload_status='payment_verified' where id=o.team_id;
 end if;
 insert into registration_history(team_id,action,new_status) values(o.team_id,'payment.'||p_outcome,
   case when p_outcome='captured' then 'approved' else 'pending_verification' end);
 return true;
end $$;

create function cyra_private.pdf_identity_guard() returns trigger
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
  if (new.reference,new.amount,new.created_at) is distinct from (old.reference,old.amount,old.created_at)
     or (old.paid_at is not null and new.paid_at is distinct from old.paid_at)
     or (old.completed_at is not null and new.completed_at is distinct from old.completed_at)
     or (new.team_id,new.provider,new.storage_provider,new.storage_target) is distinct from
     (old.team_id,old.provider,old.storage_provider,old.storage_target)
     or (old.reserved_id is not null and new.reserved_id is distinct from old.reserved_id)
     or (old.digest is not null and new.digest is distinct from old.digest)
     or (old.storage_bytes is not null and new.storage_bytes is distinct from old.storage_bytes)
     or (old.file_id is not null and new.file_id is distinct from old.file_id)
  then raise exception 'Immutable PDF identity'; end if;
  return new;
end $$;

create trigger pdf_identity before update on pdf_orders for each row execute function cyra_private.pdf_identity_guard();
create function public.pdf_transfer(p_hash text,p_digest text,p_limit int,p_token uuid default null,p_file text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare o pdf_orders; k uuid;
begin
  select * into strict o from pdf_orders where session_hash=p_hash and paid_at is not null
    and completed_at is null and file_id is null for update;
  if p_digest is null or (o.digest is not null and o.digest<>p_digest) then raise exception 'Use original PDF'; end if;
  if p_limit is null or p_limit not between 1 and 10 then raise exception 'Invalid ceiling'; end if;
  if p_token is not null then
    if o.reserved_id is distinct from p_file then raise exception 'Wrong file'; end if;
    delete from cyra_private.permits where team=o.team_id and token=p_token and document_key=p_digest
      and expires_at>clock_timestamp();
    if not found or p_file is null then raise exception 'Expired transfer'; end if;
    update pdf_orders set file_id=p_file where team_id=o.team_id;
    return p_token;
  end if;
  perform pg_advisory_xact_lock(hashtext('cyra_registration_storage_permits'));
  delete from cyra_private.permits where expires_at<=clock_timestamp();
  if exists(select from cyra_private.permits where team=o.team_id)
    or (select count(*)>=least(p_limit,min(ceiling)) from cyra_private.permits) then return null; end if;
  insert into cyra_private.permits(team,document_key,ceiling,expires_at)
    values(o.team_id,p_digest,p_limit,clock_timestamp()+interval '8 minutes')
    returning token into k;
  update pdf_orders set digest=p_digest,attempted_at=clock_timestamp() where team_id=o.team_id;
  return k;
end $$;

create function public.pdf_bind_storage(p_hash text,p_token uuid,p_digest text,p_target text,p_file text,p_size integer)
returns text language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare o pdf_orders;
begin
  select * into strict o from pdf_orders where session_hash=p_hash and paid_at is not null
    and file_id is null and digest=p_digest and storage_target=p_target for update;
  if p_file is null or p_file !~ '^[A-Za-z0-9_-]{10,128}$' or p_size is null
    or (o.reserved_id is not null and o.reserved_id<>p_file)
    or (o.storage_bytes is not null and o.storage_bytes<>p_size)
  then raise exception 'Invalid storage binding'; end if;
  perform 1 from cyra_private.permits where team=o.team_id and token=p_token
    and document_key=p_digest and expires_at>clock_timestamp() for update;
  if not found then raise exception 'Expired transfer'; end if;
  update pdf_orders set reserved_id=p_file, storage_bytes=p_size where team_id=o.team_id;
  return p_file;
end $$;

create function public.pdf_reconcile_storage(p_hash text,p_attempted timestamptz,p_digest text,p_target text,p_file text,p_size integer)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare o pdf_orders;
begin
  select * into strict o from pdf_orders where session_hash=p_hash and paid_at is not null
    and reserved_id=p_file and digest=p_digest and storage_target=p_target
    and attempted_at=p_attempted and (storage_bytes is null or storage_bytes=p_size) for update;
  if p_size is null or p_size not between 1 and 2999999 then raise exception 'Invalid size'; end if;
  if o.file_id is not null then return true; end if;
  delete from cyra_private.permits where team=o.team_id and document_key=p_digest;
  update pdf_orders set file_id=p_file,storage_bytes=p_size where team_id=o.team_id;
  return true;
end $$;

create function public.pdf_finish(p_hash text,p_rows jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare o pdf_orders; t teams; inserted int;
begin
  select * into strict o from pdf_orders where session_hash=p_hash and paid_at is not null and file_id is not null for update;
  if o.completed_at is not null then return false; end if;
  select * into strict t from teams where id=o.team_id and payment_status='approved' and registration_status='pending_verification' for update;
  if jsonb_array_length(p_rows) is distinct from t.team_size then raise exception 'Wrong roster'; end if;
  insert into ctf_credentials(participant_id,team_id,platform_username,encrypted_password,encryption_key_version)
    select p.id,t.id,p.ctf_username,r->>'encryptedPassword',r->>'keyVersion'
    from participants p join jsonb_array_elements(p_rows) r on p.id=(r->>'id')::uuid where p.team_id=t.id;
  get diagnostics inserted=row_count;
  if inserted<>t.team_size then raise exception 'Roster mismatch'; end if;
  update pdf_orders set completed_at=now() where team_id=t.id;
  update teams set registration_status='approved' where id=t.id;
  insert into email_queue(team_id,email_type,recipient_email,idempotency_key,status,scheduled_for)
    values(t.id,'registration_acknowledgement',t.leader_email,'cyra-ack-'||t.id||'-'||t.registration_reference,'queued',now());
  insert into registration_history(team_id,action,previous_status,new_status)
  values(t.id,'registration.complete','pending_verification','approved');
  return true;
end $$;

CREATE FUNCTION public.check_registration_availability(
  p_team_name TEXT DEFAULT NULL,
  p_usernames TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_emails TEXT[] DEFAULT ARRAY[]::TEXT[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_taken_usernames TEXT[];
  v_taken_emails TEXT[];
  v_team_taken BOOLEAN := false;

BEGIN
  IF p_team_name IS NOT NULL AND btrim(p_team_name) <> '' THEN
    SELECT EXISTS(
      SELECT 1 FROM public.teams WHERE lower(btrim(team_name)) = lower(btrim(p_team_name))
    ) INTO v_team_taken;
  END IF;

  IF cardinality(p_usernames)>4 or cardinality(p_emails)>4 THEN
    raise exception 'Invalid availability request';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT lower(btrim(u))), ARRAY[]::TEXT[])
  INTO v_taken_usernames
  FROM unnest(p_usernames) AS u
  WHERE btrim(u) <> ''
    AND EXISTS (
      SELECT 1 FROM public.participants p WHERE lower(btrim(p.ctf_username)) = lower(btrim(u))
    );

  SELECT COALESCE(array_agg(DISTINCT lower(btrim(e))), ARRAY[]::TEXT[])
  INTO v_taken_emails
  FROM unnest(p_emails) AS e
  WHERE btrim(e) <> ''
    AND EXISTS (
      SELECT 1 FROM public.participants p WHERE lower(btrim(p.email)) = lower(btrim(e))
    );

  RETURN jsonb_build_object(
    'team_name_taken', v_team_taken,
    'transaction_id_taken', false,
    'taken_usernames', v_taken_usernames,
    'taken_emails', v_taken_emails
  );
END;
$$;

CREATE FUNCTION public.get_admin_dashboard_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_result JSONB;
BEGIN


  SELECT jsonb_build_object(
    'total_teams', COALESCE((SELECT count(*) FROM public.teams), 0),
    'active_teams', COALESCE((SELECT count(*) FROM public.teams WHERE registration_status <> 'rejected' AND upload_status IN ('payment_pending', 'payment_verified')), 0),
    'total_participants', COALESCE((SELECT sum(team_size) FROM public.teams WHERE registration_status <> 'rejected' AND upload_status IN ('payment_pending', 'payment_verified')), 0),
    'all_participants', COALESCE((SELECT sum(team_size) FROM public.teams), 0),
    'internal_teams', COALESCE((SELECT count(*) FROM public.teams WHERE team_category = 'internal'), 0),
    'external_teams', COALESCE((SELECT count(*) FROM public.teams WHERE team_category = 'external'), 0),
    'pending_payments', COALESCE((SELECT count(*) FROM public.teams WHERE payment_status = 'pending_verification'), 0),
    'approved_registrations', COALESCE((SELECT count(*) FROM public.teams WHERE registration_status = 'approved'), 0),
    'rejected_registrations', COALESCE((SELECT count(*) FROM public.teams WHERE registration_status = 'rejected'), 0),
    'failed_uploads', COALESCE((SELECT count(*) FROM public.pdf_orders WHERE paid_at is not null and attempted_at is not null and file_id is null), 0),
    'verified_revenue_inr', COALESCE((SELECT sum(expected_amount_inr) FROM public.teams WHERE payment_status = 'approved'), 0),
    'credentials_generated', COALESCE((SELECT count(*) FROM public.ctf_credentials WHERE credential_status = 'credentials_generated'), 0),
    'emails_sent', COALESCE((SELECT count(*) FROM public.email_queue WHERE status = 'sent'), 0),
    'emails_failed', COALESCE((SELECT count(*) FROM public.email_queue WHERE status = 'failed'), 0),
    'emails_pending', COALESCE((SELECT count(*) FROM public.email_queue WHERE status in ('queued','processing')), 0),
    'platform_provisioned', COALESCE((SELECT count(*) FROM public.ctf_credentials WHERE platform_provisioning_status = 'platform_account_provisioned'), 0)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

CREATE FUNCTION public.get_email_queue_summary(
  p_daily_limit INTEGER DEFAULT 90
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_day_start TIMESTAMPTZ := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_sent_today INTEGER;
  v_queued INTEGER;
  v_processing INTEGER;
  v_failed INTEGER;
  v_total_sent INTEGER;
BEGIN
  SELECT count(*)::INTEGER INTO v_sent_today
  FROM public.email_queue WHERE status = 'sent' AND sent_at >= v_day_start;

  SELECT count(*)::INTEGER INTO v_queued
  FROM public.email_queue WHERE status = 'queued';

  SELECT count(*)::INTEGER INTO v_processing
  FROM public.email_queue WHERE status = 'processing';

  SELECT count(*)::INTEGER INTO v_failed
  FROM public.email_queue WHERE status = 'failed';

  SELECT count(*)::INTEGER INTO v_total_sent
  FROM public.email_queue WHERE status = 'sent';

  RETURN jsonb_build_object(
    'daily_limit', p_daily_limit,
    'sent_today', v_sent_today,
    'remaining_today', GREATEST(0, p_daily_limit - v_sent_today - v_processing),
    'queued', v_queued,
    'processing', v_processing,
    'failed', v_failed,
    'total_sent', v_total_sent
  );
END;
$$;

create function public.claim_daily_email_batch(p_daily_limit int default 90,p_batch_size int default 25)
returns setof public.email_queue language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare remaining int;
begin
 perform pg_advisory_xact_lock(hashtext('cyra_confirmation_mail'));
 if not exists(select from event_config where outgoing_emails_enabled)
   or p_daily_limit is null or p_daily_limit not between 1 and 1000 or p_batch_size is null then return; end if;
 select greatest(0,p_daily_limit-count(*)) into remaining from email_queue
 where status='processing' or (status='sent' and sent_at>=date_trunc('day',now(),'UTC'));
 return query
 with due as (select id from email_queue where status='queued' and scheduled_for<=now()
   order by scheduled_for,created_at limit least(greatest(p_batch_size,0),remaining) for update skip locked)
 update email_queue q set status='processing',attempts=attempts+1 from due where q.id=due.id returning q.*;
end $$;

create function cyra_private.mail_guard() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 if not ((old.status='queued' and new.status='processing') or
   (old.status='processing' and new.status in ('queued','failed','sent')) or
   (old.status='failed' and new.status='queued')) or (new.status='sent')<>(new.sent_at is not null)
 then raise exception 'Invalid delivery transition'; end if;
 return new;
end $$;
create trigger mail_guard before update on email_queue for each row execute function cyra_private.mail_guard();

-- Limit grants to this installation even on projects with permissive default ACLs.
do $$
declare t regclass; f regprocedure;
begin
 foreach t in array array['admin_users','event_config','teams','participants','pdf_orders','payment_events',
   'ctf_credentials','email_queue','registration_history','credential_export_audit_logs','admin_audit_logs',
   'cyra_private.permits']::regclass[] loop
   execute format('alter table %s enable row level security',t);
   execute format('revoke all on %s from public,anon,authenticated,service_role',t);
   if t<>'cyra_private.permits'::regclass then execute format('grant select on %s to service_role',t); end if;
 end loop;
 foreach f in array array['pdf_admit(text,jsonb,text)','pdf_record_payment(text,text,text,integer,text,text)',
   'pdf_transfer(text,text,integer,uuid,text)','pdf_bind_storage(text,uuid,text,text,text,integer)',
   'pdf_reconcile_storage(text,timestamptz,text,text,text,integer)','pdf_finish(text,jsonb)',
   'check_registration_availability(text,text[],text[])','get_admin_dashboard_summary()',
   'get_email_queue_summary(integer)','claim_daily_email_batch(integer,integer)']::regprocedure[] loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
   execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
revoke all on all functions in schema cyra_private from public,anon,authenticated,service_role;
grant usage on schema public to anon,authenticated,service_role;
grant select on event_config to anon,authenticated;
create policy public_event on event_config for select to anon,authenticated using(true);
grant select on admin_users to authenticated;
create policy own_active_profile on admin_users for select to authenticated using(id=(select auth.uid()) and is_active);
grant update on event_config to service_role;
grant update(session_hash) on pdf_orders to service_role;
grant update(platform_provisioning_status,provisioned_at,provisioned_by,updated_at) on ctf_credentials to service_role;
grant update(status,scheduled_for,last_error,resend_message_id,sent_at) on email_queue to service_role;
grant insert on admin_audit_logs,credential_export_audit_logs to service_role;
-- Support authenticated roster exports and the administrator directory.
-- The helper lives outside the exposed schema to avoid recursive profile policies.
create function cyra_private.my_role() returns text language sql stable security definer
set search_path=pg_catalog,pg_temp as $$
 select role from public.admin_users where id=auth.uid() and is_active
$$;
revoke all on function cyra_private.my_role() from public,anon,service_role;
grant execute on function cyra_private.my_role() to authenticated;
create policy directory on admin_users for select to authenticated using((select cyra_private.my_role())='super_admin');
grant select on teams,participants,registration_history,credential_export_audit_logs to authenticated;
create policy roster_teams on teams for select to authenticated using((select cyra_private.my_role()) is not null);
create policy roster_people on participants for select to authenticated using((select cyra_private.my_role()) is not null);
create policy history_read on registration_history for select to authenticated using((select cyra_private.my_role()) is not null);
create policy export_read on credential_export_audit_logs for select to authenticated
 using((select cyra_private.my_role()) in ('super_admin','admin'));

create function public.cyra_set_active(p_id uuid,p_active boolean) returns void language plpgsql security definer
set search_path=pg_catalog,public,pg_temp as $$
declare actor admin_users;
begin
 perform pg_advisory_xact_lock(hashtext('cyra_admin_directory'));
 select * into strict actor from admin_users where id=auth.uid() and is_active and role='super_admin' for update;
 if actor.id=p_id then raise exception 'Cannot change own account'; end if;
 update admin_users set is_active=p_active,updated_at=now() where id=p_id;
 if not found then raise exception 'Unknown administrator'; end if;
 insert into admin_audit_logs(actor_id,actor_email,action,target_type,target_id,details)
 values(actor.id,actor.email,'admin.access','admin_users',p_id,jsonb_build_object('active',p_active));
end $$;
revoke all on function public.cyra_set_active(uuid,boolean) from public,anon,service_role;
grant execute on function public.cyra_set_active(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
