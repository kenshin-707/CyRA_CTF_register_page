-- Requires 0015. No scheduler, endpoint, credentials or active rollout.
begin;
create schema recycling;
revoke all on schema recycling from public, anon, authenticated, service_role;
create role registration_cleanup_worker nologin noinherit;
grant registration_cleanup_worker to authenticator;
grant usage on schema public to registration_cleanup_worker;

create table recycling.policy (
  singleton boolean primary key default true check(singleton),
  capacity int not null default 300 check(capacity between 1 and 300),
  retention_seconds int not null default 900 check(retention_seconds between 900 and 2592000),
  max_retries int not null default 5 check(max_retries between 0 and 20),
  paused boolean not null default false,
  worker_enabled boolean not null default false,
  inventoried int check(inventoried between 0 and 300),
  fallbacks bigint not null default 0 check(fallbacks>=0)
);
insert into recycling.policy default values;
create table recycling.legacy_review (
  batch_id uuid primary key,
  completed boolean not null,
  checked_at timestamptz not null default clock_timestamp()
);

create table public.registration_reservation_slots (
  slot int primary key check(slot between 1 and 300),
  generation bigint not null default 0 check(generation between 0 and 9007199254740991),
  owner uuid unique
);
insert into public.registration_reservation_slots(slot) select generate_series(1,300);
alter table public.registration_upload_batches
  add column verified_digest text check(verified_digest ~ '^[a-f0-9]{64}$'),
  add column protocol smallint not null default 1,
  add column reservation uuid unique,
  add column slot int references public.registration_reservation_slots,
  add column generation bigint,
  add unique(slot,generation),
  add check((protocol=1 and num_nonnulls(reservation,slot,generation)=0)
    or (protocol=2 and num_nonnulls(reservation,slot,generation)=3 and generation>0));
alter table public.registration_reservation_slots add foreign key(owner)
  references public.registration_upload_batches(reservation);
create function recycling.protect_identity() returns trigger language plpgsql as $$
begin
  if (old.protocol,old.reservation,old.batch_id,old.team_id,old.slot,old.generation)
       is distinct from (new.protocol,new.reservation,new.batch_id,new.team_id,new.slot,new.generation)
     or (old.verified_digest is not null and old.verified_digest is distinct from new.verified_digest)
    then raise exception 'Immutable batch identity'; end if;
  return new;
end $$;
create trigger registration_protect_identity before update on public.registration_upload_batches
  for each row execute function recycling.protect_identity();
create index registration_legacy_batches on public.registration_upload_batches(batch_id) where protocol=1;

-- Survives later document edits and authorized deletion of a released team.
create table public.registration_completion_receipts (
  reservation uuid primary key,
  completion uuid not null unique,
  finalized_at timestamptz not null,
  payload jsonb not null,
  digest text not null unique check(digest ~ '^[a-f0-9]{64}$')
);
create function recycling.immutable() returns trigger language plpgsql as $$
begin raise exception 'Immutable completion receipt'; end $$;
create trigger immutable_receipt before update or delete on public.registration_completion_receipts
  for each row execute function recycling.immutable();
create table public.registration_cleanup_jobs (
  reservation uuid primary key references public.registration_completion_receipts,
  due_at timestamptz not null,
  next_try timestamptz not null,
  attempts int not null default 0 check(attempts>=0),
  retries int not null default 0 check(retries>=0),
  lease uuid unique,
  lease_until timestamptz,
  last_error text,
  stopped boolean not null default false,
  quarantined boolean not null default false,
  released_at timestamptz,
  proof text,
  request_id uuid unique,
  check((lease is null)=(lease_until is null)),
  check((released_at is null and proof is null and request_id is null) or
    (released_at is not null and released_at>=due_at and proof is not null and request_id is not null and lease is null))
);
create index registration_cleanup_due on public.registration_cleanup_jobs(next_try,reservation)
  where released_at is null and not stopped and not quarantined;
create table recycling.errors (
  reservation uuid not null references public.registration_cleanup_jobs,
  at_time timestamptz not null default clock_timestamp(),
  code text not null,
  attempt int not null
);
create index cleanup_recent on recycling.errors(at_time desc);
alter table recycling.policy enable row level security;
alter table recycling.legacy_review enable row level security;
alter table recycling.errors enable row level security;
alter table public.registration_reservation_slots enable row level security;
alter table public.registration_completion_receipts enable row level security;
alter table public.registration_cleanup_jobs enable row level security;
revoke all on public.registration_reservation_slots, public.registration_completion_receipts,
  public.registration_cleanup_jobs from public,anon,authenticated,service_role,registration_cleanup_worker;

-- Owner-only cutover. Input must enumerate the complete, privately checked legacy inventory.
-- Only finalized, independently reconciled batches can stop counting. Never change admitted.
create function recycling.reconcile(p_inventory uuid[], p_completed uuid[]) returns void
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('cyra_registration_admission'));
  select admitted into strict n from registration_batch_budget for update;
  if cardinality(p_inventory) is distinct from n or p_completed is null
    or (select count(*) from registration_upload_batches where protocol=1)<>n
    or (select count(*) from registration_upload_batches where protocol=1 and batch_id=any(p_inventory))<>n
    or (select count(*) from registration_upload_batches where protocol=1 and batch_id=any(p_completed)
        and registration_batch_finalized(team_id) and active_attempt is null and failure_code is null)
       <>cardinality(p_completed) then raise exception 'Legacy inventory mismatch'; end if;
  insert into recycling.legacy_review(batch_id,completed)
    select batch_id,batch_id=any(p_completed) from registration_upload_batches where protocol=1
    on conflict(batch_id) do update set completed=excluded.completed,checked_at=clock_timestamp();
  update recycling.policy set inventoried=n;
end $$;

create function recycling.capacity() returns table(safe boolean, held int, occupied int)
language sql stable set search_path=pg_catalog,public,pg_temp as $$
  select coalesce(p.inventoried=b.admitted and l.total=b.admitted and l.checked=b.admitted,false),
    greatest(b.admitted,l.total)-l.done,
    (select count(*)::int from registration_reservation_slots where owner is not null)
  from recycling.policy p cross join registration_batch_budget b cross join lateral (
    select count(*)::int total,count(r.batch_id)::int checked,
      count(*) filter(where r.completed)::int done
    from registration_upload_batches a left join recycling.legacy_review r using(batch_id)
    where protocol=1
  ) l
$$;

-- Keep the original business logic private and delegate within the same transaction.
alter function public.registration_init(jsonb) set schema recycling;
alter function public.registration_begin_batch(uuid,text,uuid,jsonb) set schema recycling;
alter function public.registration_commit_batch(uuid,uuid,uuid,uuid,text,jsonb) set schema recycling;
alter function public.registration_complete(uuid,text) set schema recycling;

create function public.registration_init(p_input jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
  r jsonb; c record; cfg recycling.policy; s registration_reservation_slots;
  rid uuid; want_v2 boolean := coalesce(p_input->>'recyclingEnabled'='true',false);
begin
  -- The original admission lock serializes first assignment including fallback.
  r := recycling.registration_init(p_input-'batchEligible');
  if (r->>'resumed')::boolean or r->>'teamSize'<>'4'
    or p_input->>'batchEligible' is distinct from 'true' then return r; end if;
  select * into strict cfg from recycling.policy for share;
  select * into strict c from recycling.capacity();
  if want_v2 and c.safe and cfg.worker_enabled and not cfg.paused and c.held+c.occupied<cfg.capacity then
    select * into s from registration_reservation_slots
      where owner is null and slot<=cfg.capacity order by generation,slot limit 1 for update;
    if found then
      rid := gen_random_uuid();
      insert into registration_upload_batches(team_id,protocol,reservation,slot,generation)
        values((r->>'teamId')::uuid,2,rid,s.slot,s.generation+1);
      update registration_reservation_slots set generation=generation+1,owner=rid
        where slot=s.slot and owner is null;
      if not found then raise exception 'Slot conflict'; end if;
    end if;
  elsif not want_v2 and cfg.inventoried is null and c.occupied=0 then
    -- Prior to cutover, retain the original lifetime route. Older API nodes
    -- cannot silently create new lifetime admissions after reconciliation.
    update registration_batch_budget set admitted=admitted+1 where singleton and admitted<300;
    if found then
      insert into registration_upload_batches(team_id) values((r->>'teamId')::uuid);
      return r||'{"uploadMode":"batch-v1","documentState":"needed"}'::jsonb;
    end if;
  end if;
  if rid is null then
    update recycling.policy set fallbacks=fallbacks+1;
    return r;
  end if;
  return r||'{"uploadMode":"batch-v1","documentState":"needed"}'::jsonb;
end $$;

create function recycling.owned(b public.registration_upload_batches) returns boolean
language sql stable set search_path=pg_catalog,public,pg_temp as $$
  select exists(select from registration_reservation_slots s where
    s.owner=b.reservation and s.slot=b.slot and s.generation=b.generation)
$$;

create function public.registration_begin_batch(p_team uuid,p_key text,p_attempt uuid,p_documents jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r jsonb; b registration_upload_batches;
begin
  r := recycling.registration_begin_batch(p_team,p_key,p_attempt,p_documents);
  select * into strict b from registration_upload_batches where team_id=p_team;
  if b.protocol=1 or b.status='ready' then return r; end if;
  if not recycling.owned(b) or b.failure_code='CONFLICT' then raise exception 'Registration session mismatch'; end if;
  return r||jsonb_build_object('recycling',jsonb_build_object(
    'slot',b.slot,'generation',b.generation,'reservation',b.reservation,
    'issuedAt',floor(extract(epoch from (b.claim_expires_at-interval '7 minutes'))*1000)::bigint));
end $$;

create function public.registration_commit_batch(p_team uuid,p_batch uuid,p_attempt uuid,p_correlation uuid,
  p_folder text,p_files jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare b registration_upload_batches; ok boolean; snap jsonb;
begin
  perform from teams where id=p_team for update;
  select * into strict b from registration_upload_batches where team_id=p_team for update;
  if b.protocol=2 and b.status<>'ready' and (not recycling.owned(b) or b.claim_expires_at<=clock_timestamp()
    or p_correlation is null) then raise exception 'Registration session mismatch'; end if;
  ok := recycling.registration_commit_batch(p_team,p_batch,p_attempt,p_correlation,p_folder,p_files);
  if ok and b.protocol=2 and b.status<>'ready' then
    select * into strict b from registration_upload_batches where team_id=p_team;
    snap := recycling.snapshot(b,true);
    if snap is null then raise exception 'Document metadata mismatch'; end if;
    update registration_upload_batches set verified_digest=recycling.digest(snap) where team_id=p_team;
  end if;
  return ok;
end $$;

-- Canonical JSON for this protocol's ASCII keys, strings, nulls and safe integers.
create function recycling.canonical(v jsonb) returns text language plpgsql immutable strict as $$
begin
  case jsonb_typeof(v)
    when 'array' then return '['||coalesce((select string_agg(recycling.canonical(value),',' order by ordinality)
      from jsonb_array_elements(v) with ordinality),'')||']';
    when 'object' then return '{'||coalesce((select string_agg(to_json(key)::text||':'||
      recycling.canonical(value),',' order by key collate "C") from jsonb_each(v)),'')||'}';
    else return v::text;
  end case;
end $$;
create function recycling.digest(v jsonb) returns text language sql immutable strict as $$
  select encode(sha256(convert_to(recycling.canonical(v),'UTF8')),'hex')
$$;

-- Reconstruct only the original confirmed set, never a substituted document.
-- Lock the live links through this transaction only. No external calls here.
create function recycling.snapshot(b public.registration_upload_batches, committing boolean default false) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare t teams; m jsonb; ids jsonb;
begin
  select * into t from teams where id=b.team_id for share;
  if not found or b.status<>'ready' or b.active_attempt is not null or b.claim_expires_at is not null
    or b.failure_code is not null or b.correlation_id is null or t.team_size<>4
    or (not committing and t.upload_status not in ('payment_pending','payment_verified'))
    or t.drive_folder_id is distinct from b.folder_id or not recycling.owned(b)
    then return null; end if;
  perform from registration_documents where team_id=t.id order by id for share;
  perform from participants where team_id=t.id order by id for share;
  perform from payments where team_id=t.id for share;
  if (select count(*) from participants where team_id=t.id)<>4 or
    exists(select from registration_documents where team_id=t.id and upload_status='uploading')
    then return null; end if;
  with docs as (
    select d.*, coalesce(p.participant_order,5) pos
    from registration_documents d left join participants p on p.id=d.participant_id and p.team_id=t.id
    where d.team_id=t.id and d.registration_reference=t.registration_reference
      and d.drive_parent_folder_id=b.folder_id and d.upload_status='uploaded'
      and d.drive_file_id=b.confirmed->>d.id::text and d.upload_digest ~ '^[0-9a-f]{64}$'
      and ((d.document_type='college_id' and p.participant_order between 1 and 4
            and p.college_id_path='gdrive://'||d.drive_file_id)
        or (d.document_type='payment_proof' and d.participant_id is null and exists(
          select from payments where team_id=t.id and screenshot_path='gdrive://'||d.drive_file_id)))
  )
  select jsonb_agg(jsonb_build_object('documentId',id,'participantId',participant_id,
    'category',case when pos=5 then 'payment_proof' else 'participant_id' end,
    'filename',storage_file_name,'mimeType',mime_type,'sizeBytes',file_size,'sha256',upload_digest) order by pos),
    jsonb_build_array(b.folder_id)||jsonb_agg(drive_file_id order by pos)
    into m,ids from docs having count(*)=5 and count(distinct pos)=5 and count(distinct drive_file_id)=5;
  if m is null then return null; end if;
  return jsonb_build_object('reservation',b.reservation,'generation',b.generation,'slot',b.slot,
    'teamId',t.id,'registrationReference',t.registration_reference,'batchId',b.batch_id,
    'manifest',m,'fingerprint',recycling.digest(m),'ids',ids);
end $$;

create function public.registration_complete(p_team uuid,p_key text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r jsonb; b registration_upload_batches; snap jsonb; cid uuid;
  finished timestamptz; due timestamptz;
begin
  r := recycling.registration_complete(p_team,p_key);
  select * into b from registration_upload_batches where team_id=p_team and protocol=2 for update;
  if not found or exists(select from registration_completion_receipts where reservation=b.reservation)
    then return r; end if;
  snap := recycling.snapshot(b);
  if snap is null or b.verified_digest is distinct from recycling.digest(snap) then
    raise exception 'Registration incomplete'; end if;
  cid := gen_random_uuid();
  finished := clock_timestamp();
  due := finished+make_interval(secs=>(select retention_seconds from recycling.policy));
  snap := snap||jsonb_build_object('completion',cid,'finalized',floor(extract(epoch from finished))::bigint);
  insert into registration_completion_receipts values(b.reservation,cid,finished,snap,recycling.digest(snap));
  insert into registration_cleanup_jobs(reservation,due_at,next_try) values(b.reservation,due,due);
  return r;
end $$;

-- Worker order: one locked job, team, batch, document links, then slot.
-- A duplicate submission never locks or updates the existing job.
create function recycling.eligible(r public.registration_completion_receipts) returns boolean
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare b registration_upload_batches;
begin
  if r.finalized_at+interval '900 seconds'>clock_timestamp() then return false; end if;
  perform from teams where id=(r.payload->>'teamId')::uuid for share;
  select * into b from registration_upload_batches where reservation=r.reservation for share;
  return found and recycling.snapshot(b) is not distinct from (r.payload-'completion'-'finalized');
end $$;

create function recycling.failure(j public.registration_cleanup_jobs,code text) returns void
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare conflict boolean := code in ('REFERENCE_CONFLICT','IDENTITY_CONFLICT','VAULT_EDIT','INVALID_PROOF');
begin
  insert into recycling.errors(reservation,code,attempt) values(j.reservation,code,j.attempts);
  update registration_cleanup_jobs set last_error=code,lease=null,lease_until=null,
    quarantined=conflict,stopped=retries>=(select max_retries from recycling.policy),
    retries=retries+1,next_try=clock_timestamp()+make_interval(secs=>least(3600,60*(1<<least(6,retries))))
    where reservation=j.reservation and released_at is null;
end $$;

create function public.registration_cleanup_claim() returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare j registration_cleanup_jobs; r registration_completion_receipts; ts timestamptz:=clock_timestamp();
begin
  if not exists(select from recycling.policy where worker_enabled and not paused) then return null; end if;
  select * into j from registration_cleanup_jobs where released_at is null and not stopped and not quarantined
    and due_at<=ts and next_try<=ts and (lease is null or lease_until<=ts)
    order by next_try,reservation limit 1 for update skip locked;
  if not found then return null; end if;
  if j.lease is not null then
    perform recycling.failure(j,'LEASE_EXPIRED');
    return '{"deferred":true}';
  end if;
  select * into strict r from registration_completion_receipts where reservation=j.reservation;
  if recycling.eligible(r) is not true then
    perform recycling.failure(j,'REFERENCE_CONFLICT');
    return '{"deferred":true}';
  end if;
  ts := clock_timestamp();
  update registration_cleanup_jobs set lease=gen_random_uuid(),lease_until=ts+interval '60 seconds',
    attempts=attempts+1 where reservation=j.reservation returning * into j;
  return jsonb_build_object('lease',j.lease,'payload',r.payload,'digest',r.digest,
    'issuedAt',floor(extract(epoch from ts)*1000)::bigint);
end $$;

create function public.registration_cleanup_fail(p_lease uuid,p_code text) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare j registration_cleanup_jobs;
begin
  select * into j from registration_cleanup_jobs where lease=p_lease and released_at is null
    and lease_until>clock_timestamp() for update;
  if not found then return false; end if;
  if p_code is null or p_code not in ('TRANSPORT','IDENTITY_CONFLICT','INVALID_PROOF','BUSY','REJECTED')
    then raise exception 'Unknown failure'; end if;
  perform recycling.failure(j,p_code);
  return true;
end $$;

-- Verify the worker-checked HMAC independently using the same dedicated Vault key.
-- The worker cannot read Vault, write slots or choose a release payload.
create function public.registration_cleanup_settle(p_lease uuid,p_request uuid,p_digest text,p_proof text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,extensions,pg_temp as $$
declare j registration_cleanup_jobs; r registration_completion_receipts; k text; expected text;
begin
  select * into j from registration_cleanup_jobs where lease=p_lease and released_at is null
    and lease_until>clock_timestamp() and due_at<=clock_timestamp() for update;
  if not found then return false; end if;
  select * into strict r from registration_completion_receipts where reservation=j.reservation;
  select decrypted_secret into strict k from vault.decrypted_secrets where name='batch_cleanup_hmac';
  if k is null or k !~ '^[a-f0-9]{64}$' then raise exception 'Cleanup key unavailable'; end if;
  expected := encode(hmac('released.'||p_request::text||'.'||r.digest,k,'sha256'),'hex');
  if p_request is null or p_digest is distinct from r.digest or p_proof is distinct from expected
    then return false; end if;
  if recycling.eligible(r) is not true then
    perform recycling.failure(j,'REFERENCE_CONFLICT');
    return false;
  end if;
  update registration_reservation_slots set owner=null where owner=r.reservation
    and slot=(r.payload->>'slot')::int and generation=(r.payload->>'generation')::bigint
    and j.lease_until>clock_timestamp();
  if not found then raise exception 'Stale cleanup'; end if;
  update registration_cleanup_jobs set lease=null,lease_until=null,last_error=null,
    released_at=clock_timestamp(),proof=p_proof,request_id=p_request where reservation=j.reservation;
  return true;
end $$;

-- One bounded aggregate for successful worker invocations, separate from job outcomes.
create table recycling.worker_stats (
  singleton boolean primary key default true check(singleton),
  last_success timestamptz not null,
  last_elapsed_ms integer not null check(last_elapsed_ms>=0),
  runs bigint not null default 1
);
alter table recycling.worker_stats enable row level security;
create function public.registration_cleanup_report(p_elapsed_ms int) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  insert into recycling.worker_stats(last_success,last_elapsed_ms) values(clock_timestamp(),p_elapsed_ms)
    on conflict(singleton) do update set runs=worker_stats.runs+1,
      last_success=excluded.last_success,last_elapsed_ms=excluded.last_elapsed_ms;
  return true;
end $$;

-- Reserve the original evidence before an external archive. Never block Vault reads.
-- An operator must investigate an interrupted edit before authorizing another cleanup.
create function public.registration_reservation_edit(p_team uuid,p_delete boolean) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare rid uuid; j registration_cleanup_jobs;
begin
  select reservation into rid from registration_upload_batches where team_id=p_team and protocol=2;
  if not found then return true; end if;
  select * into j from registration_cleanup_jobs where reservation=rid for update;
  if not found then return false; end if;
  if j.released_at is not null then return true; end if;
  if p_delete or j.lease is not null then return false; end if;
  perform recycling.failure(j,'VAULT_EDIT');
  return true;
end $$;

create function public.registration_recycling_admin(p_actor uuid,p_action text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare a admin_users; cfg recycling.policy; c record; ts timestamptz:=clock_timestamp(); n int;
begin
  select * into strict a from admin_users where id=p_actor and is_active and role='super_admin';
  if p_action in ('pause','resume') then
    update recycling.policy set paused=p_action='pause';
  elsif p_action='retry' then
    update registration_cleanup_jobs set stopped=false,next_try=ts,retries=0
      where stopped and not quarantined and lease is null and released_at is null and due_at<=ts;
    get diagnostics n=row_count;
  elsif p_action is distinct from 'stats' then raise exception 'Invalid action'; end if;
  if p_action<>'stats' then
    insert into admin_audit_logs(actor_id,actor_email,action,target_type,details)
      values(a.id,a.email,'registration.recycling.'||p_action,'reservation_pool',jsonb_build_object('retried',n));
  end if;
  select * into strict cfg from recycling.policy;
  select * into strict c from recycling.capacity();
  return jsonb_build_object('maximum',cfg.capacity,'occupied',c.occupied+c.held,'legacy',c.held,
    'available',case when c.safe then greatest(0,cfg.capacity-c.occupied-c.held) else 0 end,
    'paused',cfg.paused,'enabled',cfg.worker_enabled,'reconciled',c.safe,'fallbacks',cfg.fallbacks,
    'retention',count(*) filter(where released_at is null and due_at>ts),
    'ready',count(*) filter(where released_at is null and not stopped and not quarantined and next_try<=ts
       and due_at<=ts and (lease is null or lease_until<=ts)),
    'recycled',count(released_at),'lastSuccess',(select last_success from recycling.worker_stats),
    'failed',count(*) filter(where released_at is null and last_error is not null),
    'recovery',count(*) filter(where stopped or quarantined or lease_until<=ts)
       +(select count(*) from registration_upload_batches where status='recovery' or claim_expires_at<=ts),
    'history',coalesce((select jsonb_agg(h) from
       (select at_time,code,attempt from recycling.errors order by at_time desc limit 20) h),'[]'::jsonb))
    from registration_cleanup_jobs;
end $$;

revoke all on all functions in schema recycling from public,anon,authenticated,service_role;
revoke all on all tables in schema recycling from public,anon,authenticated,service_role;
do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.registration_init(jsonb)'::regprocedure,
    'public.registration_begin_batch(uuid,text,uuid,jsonb)'::regprocedure,
    'public.registration_commit_batch(uuid,uuid,uuid,uuid,text,jsonb)'::regprocedure,
    'public.registration_complete(uuid,text)'::regprocedure,
    'public.registration_reservation_edit(uuid,boolean)'::regprocedure,
    'public.registration_recycling_admin(uuid,text)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated',f);
    execute format('grant execute on function %s to service_role',f);
  end loop;
  foreach f in array array[
    'public.registration_cleanup_report(integer)'::regprocedure,
    'public.registration_cleanup_claim()'::regprocedure,
    'public.registration_cleanup_settle(uuid,uuid,text,text)'::regprocedure,
    'public.registration_cleanup_fail(uuid,text)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
    execute format('grant execute on function %s to registration_cleanup_worker',f);
  end loop;
end $$;
commit;
