-- Additive update for fresh schema (requires 0001..0008).
-- Run once as database owner in a single transaction while public registration is closed.
-- Adds:
--   1. public.team_credentials (separate, encrypted, immutable team password storage)
--   2. Immutability trigger on public.ctf_credentials password/identity columns
--   3. Opaque payment session tracking on public.pdf_orders + public.payment_session_attempts
--   4. Enhanced replay/payload verification fields on public.payment_events
--   5. Atomic RPCs:
--      - public.pdf_create_payment_order
--      - public.pdf_record_payment_v2
--      - public.pdf_retry_payment
--      - public.pdf_cancel_order
--      - public.pdf_finish_atomic (1 team password + N individual passwords in ONE transaction)
-- Does NOT enable public registration, real payments, or outgoing emails.

begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public, pg_temp;

-- 1. Separate encrypted team password storage (mirrors ctf_credentials crypto contract)
create table public.team_credentials (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null unique references public.teams(id),
  team_name text not null check (length(btrim(team_name)) between 2 and 120),
  encrypted_password text not null,
  encryption_key_version text not null default 'v1',
  credential_status text not null default 'credentials_generated'
    check (credential_status = 'credentials_generated'),
  generated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    encryption_key_version ~ '^[a-zA-Z0-9_-]+$'
    and split_part(encrypted_password, ':', 1) = encryption_key_version
    and encrypted_password ~ '^[a-zA-Z0-9_-]+:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]{27}=$'
  )
);
create index team_credentials_generated on public.team_credentials(generated_at desc);

create function cyra_private.protect_team_credentials() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  raise exception 'Team credentials are immutable once issued';
end $$;
create trigger team_credentials_immutable
  before update or delete on public.team_credentials
  for each row execute function cyra_private.protect_team_credentials();

create function cyra_private.protect_ctf_credential_secret() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Participant credentials cannot be deleted';
  end if;
  if (new.participant_id, new.team_id, new.platform_username, new.encrypted_password,
      new.encryption_key_version, new.credential_status, new.generated_at)
     is distinct from
     (old.participant_id, old.team_id, old.platform_username, old.encrypted_password,
      old.encryption_key_version, old.credential_status, old.generated_at)
  then
    raise exception 'Issued participant credentials are immutable';
  end if;
  return new;
end $$;
create trigger ctf_credentials_secret_immutable
  before update or delete on public.ctf_credentials
  for each row execute function cyra_private.protect_ctf_credential_secret();

-- 2. Extend pdf_orders with opaque payment reference & lifecycle states
alter table public.pdf_orders
  add column payment_session_ref text unique
    check (payment_session_ref is null or payment_session_ref ~ '^PAY-[A-F0-9]{24}$'),
  add column payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'cancelled', 'uncertain')),
  add column payment_attempts integer not null default 1
    check (payment_attempts >= 1),
  add column failed_at timestamptz,
  add column cancelled_at timestamptz,
  add column last_payment_error text,
  add column last_payment_event_at timestamptz,
  add constraint pdf_orders_paid_status_check
    check (paid_at is null or payment_status = 'paid'),
  add constraint pdf_orders_cancelled_check
    check (cancelled_at is null or (paid_at is null and completed_at is null and payment_status = 'cancelled'));

-- Backfill payment_status for any already-paid row (if any exist)
update public.pdf_orders set payment_status = 'paid' where paid_at is not null and payment_status <> 'paid';

-- Preserve every opaque payment reference issued across retries so delayed callbacks resolve safely
create table public.payment_session_attempts (
  payment_ref text primary key check (payment_ref ~ '^PAY-[A-F0-9]{24}$'),
  team_id uuid not null references public.pdf_orders(team_id),
  attempt_number integer not null check (attempt_number >= 1),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'cancelled', 'uncertain')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, attempt_number)
);
create index payment_attempts_team on public.payment_session_attempts(team_id, attempt_number desc);
create trigger payment_attempt_touch before update on public.payment_session_attempts
  for each row execute function cyra_private.touch();

-- Tighten identity guard so paid status can never regress
create or replace function cyra_private.pdf_identity_guard() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if (new.reference, new.amount, new.created_at) is distinct from (old.reference, old.amount, old.created_at)
     or (old.paid_at is not null and new.paid_at is distinct from old.paid_at)
     or (old.paid_at is not null and new.payment_status is distinct from 'paid')
     or (old.completed_at is not null and new.completed_at is distinct from old.completed_at)
     or (new.team_id, new.provider, new.storage_provider, new.storage_target) is distinct from
        (old.team_id, old.provider, old.storage_provider, old.storage_target)
     or (old.reserved_id is not null and new.reserved_id is distinct from old.reserved_id)
     or (old.digest is not null and new.digest is distinct from old.digest)
     or (old.storage_bytes is not null and new.storage_bytes is distinct from old.storage_bytes)
     or (old.file_id is not null and new.file_id is distinct from old.file_id)
  then raise exception 'Immutable PDF identity'; end if;
  return new;
end $$;

-- 3. Extend payment_events for replay digest & expanded outcomes
alter table public.payment_events
  drop constraint payment_events_outcome_check,
  add constraint payment_events_outcome_check
    check (outcome in ('captured', 'failed', 'cancelled', 'pending', 'uncertain')),
  add column payload_digest text
    check (payload_digest is null or payload_digest ~ '^[0-9a-f]{64}$'),
  add column payment_ref text
    check (payment_ref is null or payment_ref ~ '^PAY-[A-F0-9]{24}$');

-- 4. Pending order creation reusing pdf_admit + assigning opaque payment reference
create function public.pdf_create_payment_order(
  p_hash text,
  p_input jsonb,
  p_target text,
  p_payment_ref text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  tid uuid;
  o public.pdf_orders;
  t public.teams;
begin
  if p_payment_ref is null or p_payment_ref !~ '^PAY-[A-F0-9]{24}$' then
    raise exception 'Invalid payment reference';
  end if;
  tid := public.pdf_admit(p_hash, p_input, p_target);
  select * into strict o from public.pdf_orders where team_id = tid for update;
  if o.cancelled_at is not null then
    raise exception 'Order cancelled';
  end if;
  if o.payment_session_ref is null then
    update public.pdf_orders set payment_session_ref = p_payment_ref where team_id = tid returning * into strict o;
    insert into public.payment_session_attempts(payment_ref, team_id, attempt_number, status)
    values (p_payment_ref, tid, o.payment_attempts, o.payment_status);
  end if;
  select * into strict t from public.teams where id = tid;
  return jsonb_build_object(
    'team_id', tid,
    'reference', o.reference,
    'registration_reference', t.registration_reference,
    'team_name', t.team_name,
    'payment_reference', o.payment_session_ref,
    'amount', o.amount,
    'team_size', t.team_size,
    'payment_status', o.payment_status,
    'status', case
      when o.completed_at is not null then 'complete'
      when o.file_id is not null then 'stored'
      when o.paid_at is not null then 'paid'
      else o.payment_status
    end
  );
end $$;

-- 5. Retry payment for failed orders only (never allows duplicate charges on paid/uncertain orders)
create function public.pdf_retry_payment(
  p_hash text,
  p_new_payment_ref text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o public.pdf_orders;
  t public.teams;
  next_attempt integer;
begin
  if p_new_payment_ref is null or p_new_payment_ref !~ '^PAY-[A-F0-9]{24}$' then
    raise exception 'Invalid payment reference';
  end if;
  select * into strict o from public.pdf_orders where session_hash = p_hash for update;
  if o.paid_at is not null or o.completed_at is not null then
    raise exception 'Order already paid';
  end if;
  if o.cancelled_at is not null or o.payment_status = 'cancelled' then
    raise exception 'Order cancelled';
  end if;
  if o.payment_status = 'uncertain' then
    raise exception 'Payment reconciliation in progress';
  end if;
  if o.payment_status <> 'failed' then
    raise exception 'Payment attempt already active';
  end if;
  next_attempt := o.payment_attempts + 1;
  update public.pdf_orders
  set payment_session_ref = p_new_payment_ref,
      payment_status = 'pending',
      payment_attempts = next_attempt,
      failed_at = null,
      last_payment_error = null
  where team_id = o.team_id
  returning * into strict o;
  insert into public.payment_session_attempts(payment_ref, team_id, attempt_number, status)
  values (p_new_payment_ref, o.team_id, next_attempt, 'pending');
  select * into strict t from public.teams where id = o.team_id;
  insert into public.registration_history(team_id, action, previous_status, new_status, notes)
  values (o.team_id, 'payment.retry', 'failed', 'pending', 'Attempt ' || next_attempt);
  return jsonb_build_object(
    'team_id', o.team_id,
    'reference', o.reference,
    'registration_reference', t.registration_reference,
    'team_name', t.team_name,
    'payment_reference', o.payment_session_ref,
    'amount', o.amount,
    'team_size', t.team_size,
    'payment_status', o.payment_status,
    'attempt', next_attempt,
    'status', 'pending'
  );
end $$;

-- 6. Cancel unpaid/failed order (blocks cancelling paid or uncertain orders)
create function public.pdf_cancel_order(p_hash text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o public.pdf_orders;
begin
  select * into strict o from public.pdf_orders where session_hash = p_hash for update;
  if o.cancelled_at is not null then
    return true;
  end if;
  if o.paid_at is not null or o.completed_at is not null then
    raise exception 'Cannot cancel paid order';
  end if;
  if o.payment_status = 'uncertain' then
    raise exception 'Cannot cancel while payment is reconciling';
  end if;
  update public.pdf_orders
  set payment_status = 'cancelled',
      cancelled_at = now(),
      last_payment_event_at = now()
  where team_id = o.team_id;
  update public.payment_session_attempts
  set status = 'cancelled'
  where team_id = o.team_id and status = 'pending';
  update public.teams
  set payment_status = 'rejected',
      registration_status = 'rejected'
  where id = o.team_id and payment_status = 'pending_verification';
  insert into public.registration_history(team_id, action, previous_status, new_status, notes)
  values (o.team_id, 'payment.cancelled', o.payment_status, 'cancelled', 'Cancelled by registrant');
  return true;
end $$;

-- 7. Authoritative callback verification & atomic status transition
-- Resolves any attempt's opaque payment_session_ref (or legacy order reference).
create function public.pdf_record_payment_v2(
  p_payment_ref text,
  p_event text,
  p_payment text,
  p_amount integer,
  p_currency text,
  p_outcome text,
  p_payload_digest text default null,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o public.pdf_orders;
  prior public.payment_events;
  attempt_team uuid;
  late_capture boolean := false;
begin
  if p_outcome is null or p_outcome not in ('captured', 'failed', 'cancelled', 'pending', 'uncertain') then
    raise exception 'Invalid payment outcome';
  end if;
  if p_payload_digest is not null and p_payload_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid payload digest';
  end if;

  select team_id into attempt_team from public.payment_session_attempts where payment_ref = p_payment_ref;
  if found then
    select * into strict o from public.pdf_orders where team_id = attempt_team for update;
  else
    select * into strict o from public.pdf_orders
    where payment_session_ref = p_payment_ref or reference = p_payment_ref
    for update;
  end if;

  if p_amount is distinct from o.amount or p_currency is distinct from 'INR' then
    raise exception 'Payment mismatch';
  end if;

  select * into prior from public.payment_events
  where event_id = p_event or provider_payment_id = p_payment;
  if found then
    if (prior.reference, prior.provider_payment_id, prior.outcome) is distinct from (o.reference, p_payment, p_outcome)
       or (prior.payload_digest is not null and p_payload_digest is not null and prior.payload_digest <> p_payload_digest)
       or exists (select 1 from public.payment_events where event_id = p_event and provider_payment_id <> p_payment)
    then
      raise exception 'Conflicting event';
    end if;
    return jsonb_build_object(
      'applied', false,
      'duplicate', true,
      'team_id', o.team_id,
      'reference', o.reference,
      'payment_status', o.payment_status
    );
  end if;

  -- Never downgrade a paid order on late/out-of-order non-capture events
  if o.paid_at is not null then
    if p_outcome = 'captured' then
      raise exception 'Already paid';
    end if;
    insert into public.payment_events(event_id, reference, provider_payment_id, amount_inr, currency, outcome, payload_digest, payment_ref)
    values (p_event, o.reference, p_payment, p_amount, p_currency, p_outcome, p_payload_digest,
      case when p_payment_ref ~ '^PAY-[A-F0-9]{24}$' then p_payment_ref else null end);
    return jsonb_build_object(
      'applied', false,
      'duplicate', false,
      'ignored_after_paid', true,
      'team_id', o.team_id,
      'reference', o.reference,
      'payment_status', o.payment_status
    );
  end if;

  insert into public.payment_events(event_id, reference, provider_payment_id, amount_inr, currency, outcome, payload_digest, payment_ref)
  values (p_event, o.reference, p_payment, p_amount, p_currency, p_outcome, p_payload_digest,
    case when p_payment_ref ~ '^PAY-[A-F0-9]{24}$' then p_payment_ref else null end);

  if p_outcome = 'captured' then
    late_capture := o.cancelled_at is not null;
    update public.pdf_orders
    set paid_at = now(),
        payment_status = 'paid',
        cancelled_at = null,
        failed_at = null,
        last_payment_error = null,
        last_payment_event_at = now()
    where team_id = o.team_id;
    update public.payment_session_attempts
    set status = 'paid'
    where team_id = o.team_id and payment_ref = p_payment_ref;
    update public.teams
    set payment_status = 'approved',
        upload_status = 'payment_verified',
        registration_status = case when registration_status = 'rejected' then 'pending_verification' else registration_status end
    where id = o.team_id;
    insert into public.registration_history(team_id, action, previous_status, new_status, notes)
    values (
      o.team_id,
      case when late_capture then 'payment.late_captured' else 'payment.captured' end,
      o.payment_status,
      'paid',
      left(coalesce(p_reason, 'Verified payment callback'), 240)
    );
    return jsonb_build_object(
      'applied', true,
      'duplicate', false,
      'late_capture', late_capture,
      'team_id', o.team_id,
      'reference', o.reference,
      'payment_status', 'paid'
    );
  end if;

  -- Non-capture transitions only mutate the active (non-cancelled) order
  if o.cancelled_at is null then
    update public.pdf_orders
    set payment_status = p_outcome,
        failed_at = case when p_outcome = 'failed' then now() else failed_at end,
        cancelled_at = case when p_outcome = 'cancelled' then now() else cancelled_at end,
        last_payment_error = left(p_reason, 240),
        last_payment_event_at = now()
    where team_id = o.team_id;
    update public.payment_session_attempts
    set status = p_outcome
    where team_id = o.team_id and payment_ref = p_payment_ref;
    if p_outcome = 'cancelled' then
      update public.teams
      set payment_status = 'rejected',
          registration_status = 'rejected'
      where id = o.team_id and payment_status = 'pending_verification';
    end if;
    insert into public.registration_history(team_id, action, previous_status, new_status, notes)
    values (o.team_id, 'payment.' || p_outcome, o.payment_status, p_outcome, left(p_reason, 240));
  end if;

  return jsonb_build_object(
    'applied', o.cancelled_at is null,
    'duplicate', false,
    'team_id', o.team_id,
    'reference', o.reference,
    'payment_status', case when o.cancelled_at is not null then 'cancelled' else p_outcome end
  );
end $$;

-- 8. ATOMIC registration finalization issuing BOTH:
--    - 1 unique encrypted team password (public.team_credentials)
--    - N unique encrypted individual participant passwords (public.ctf_credentials)
--    - completed status on pdf_orders & approved status on teams
--    - unique confirmation email queue entry (no credentials in email)
--    - registration completion history record
-- Rolls back ALL of the above together if any step fails while preserving verified payment & PDF receipt.
-- Strictly immutable: never regenerates or replaces already-issued credentials.
create function public.pdf_finish_atomic(
  p_hash text,
  p_rows jsonb,
  p_team_credential jsonb
) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  o public.pdf_orders;
  t public.teams;
  inserted_people integer;
  inserted_team integer;
  team_enc text := p_team_credential->>'encryptedPassword';
  team_ver text := p_team_credential->>'keyVersion';
begin
  select * into strict o
  from public.pdf_orders
  where session_hash = p_hash and paid_at is not null and file_id is not null
  for update;

  if o.completed_at is not null then
    return false;
  end if;

  select * into strict t
  from public.teams
  where id = o.team_id and payment_status = 'approved' and registration_status = 'pending_verification'
  for update;

  -- Never overwrite or regenerate credentials if either table already has records for this team
  if exists (select 1 from public.team_credentials where team_id = t.id)
     or exists (select 1 from public.ctf_credentials where team_id = t.id)
  then
    raise exception 'Credentials already exist for team';
  end if;

  if jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_array_length(p_rows) is distinct from t.team_size
     or team_enc is null or team_ver is null
     or team_enc = '' or team_ver = ''
  then
    raise exception 'Wrong roster or missing team credential';
  end if;

  insert into public.team_credentials(team_id, team_name, encrypted_password, encryption_key_version)
  values (t.id, t.team_name, team_enc, team_ver);
  get diagnostics inserted_team = row_count;
  if inserted_team <> 1 then
    raise exception 'Team credential insert failed';
  end if;

  insert into public.ctf_credentials(participant_id, team_id, platform_username, encrypted_password, encryption_key_version)
  select p.id, t.id, p.ctf_username, r->>'encryptedPassword', r->>'keyVersion'
  from public.participants p
  join jsonb_array_elements(p_rows) r on p.id = (r->>'id')::uuid
  where p.team_id = t.id;
  get diagnostics inserted_people = row_count;
  if inserted_people <> t.team_size then
    raise exception 'Roster mismatch';
  end if;

  update public.pdf_orders set completed_at = now() where team_id = t.id;
  update public.teams set registration_status = 'approved' where id = t.id;

  insert into public.email_queue(team_id, email_type, recipient_email, idempotency_key, status, scheduled_for)
  values (t.id, 'registration_acknowledgement', t.leader_email, 'cyra-ack-' || t.id || '-' || t.registration_reference, 'queued', now());

  insert into public.registration_history(team_id, action, previous_status, new_status, notes)
  values (
    t.id,
    'registration.complete',
    'pending_verification',
    'approved',
    'Atomic issuance: 1 team credential + ' || t.team_size || ' participant credential(s)'
  );

  return true;
end $$;

-- 9. Strict least-privilege RLS and grants
alter table public.team_credentials enable row level security;
revoke all on public.team_credentials from public, anon, authenticated, service_role;
grant select on public.team_credentials to service_role;

alter table public.payment_session_attempts enable row level security;
revoke all on public.payment_session_attempts from public, anon, authenticated, service_role;
grant select on public.payment_session_attempts to service_role;

revoke all on function cyra_private.protect_team_credentials(), cyra_private.protect_ctf_credential_secret()
  from public, anon, authenticated, service_role;

do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.pdf_create_payment_order(text,jsonb,text,text)'::regprocedure,
    'public.pdf_retry_payment(text,text)'::regprocedure,
    'public.pdf_cancel_order(text)'::regprocedure,
    'public.pdf_record_payment_v2(text,text,text,integer,text,text,text,text)'::regprocedure,
    'public.pdf_finish_atomic(text,jsonb,jsonb)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
