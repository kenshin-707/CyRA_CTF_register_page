-- Apply as a single migration before enabling the new backend.
-- All entry points are invoker rights and restricted to service_role.
begin;

-- The obsolete single-step RPC cannot enforce the upload/session gate.
revoke execute on function public.register_team(text,text,text,text,text,jsonb)
  from public, anon, authenticated;

alter table public.registration_documents add column if not exists upload_digest text;

-- The published start is a lower bound independent of edits to display-only timeline entries.
-- Admission and completion share a short transaction lock. No remote I/O occurs here.
create or replace function public.registration_gate(p_reserve boolean)
returns public.event_config language plpgsql set search_path = public, pg_temp as $$
declare
  cfg event_config;
  occupied bigint;
begin
  select * into strict cfg from event_config for share;
  if cfg.registration_open is not true or cfg.closure_reason is distinct from 'open'
     or cfg.registration_closes_at is null
     or clock_timestamp() < timestamptz '2026-12-15 00:00:00+05:30'
     or clock_timestamp() > cfg.registration_closes_at then
    raise exception 'Registration Closed';
  end if;
  select coalesce(sum(team_size), 0) into occupied from teams
    where registration_status <> 'rejected' and
      (upload_status in ('submitted','payment_pending','payment_verified')
       or (p_reserve and upload_status = 'uploading' and created_at >= now() - interval '10 minutes'));
  -- One final team may cross the limit, only when the prior total is below it.
  if occupied >= 2000 then raise exception 'Registration Closed'; end if;
  return cfg;
end $$;

create or replace function public.registration_init(p_input jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  cfg event_config;
  t teams;
  members jsonb := p_input->'participants';
  n int := jsonb_array_length(members);
  leader jsonb;
  resumed boolean;
  available jsonb;
  key_value text := p_input->>'idempotencyKey';
  tx text := p_input->>'transactionId';
  team_label text := p_input->>'teamName';
begin
  perform pg_advisory_xact_lock(hashtext('cyra_registration_admission'));
  select * into t from teams where idempotency_key = key_value for update;
  resumed := found;
  -- A lost success response can be recovered after closure without new admission.
  if resumed and t.upload_status in ('payment_pending','payment_verified') then
    select * into strict cfg from event_config;
  else
    cfg := registration_gate(not resumed);
  end if;
  if n not between cfg.min_team_size and least(4,cfg.max_team_size)
     or (p_input->>'acceptedTermsAndPrivacy') is distinct from 'true'
     or tx !~ '^[0-9]{12}$' or length(key_value) not between 8 and 120 then
    raise exception 'Invalid registration';
  end if;
  select value into strict leader from jsonb_array_elements(members) where value->>'is_leader' = 'true';

  if resumed then
    if t.team_name <> team_label or t.transaction_id <> tx or t.team_size <> n
       or t.college_name <> (p_input->>'collegeName')
       or t.team_category <> (p_input->>'teamCategory') or t.registration_status = 'rejected'
       or lower(t.leader_email) <> lower(leader->>'email')
       or (select count(*) from participants p where p.team_id=t.id
           and lower(p.email)=lower(members->(p.participant_order-1)->>'email')
           and lower(p.ctf_username)=lower(members->(p.participant_order-1)->>'ctf_username')
           and p.full_name=members->(p.participant_order-1)->>'full_name'
           and p.college_name=members->(p.participant_order-1)->>'college_name'
           and p.phone_number=members->(p.participant_order-1)->>'phone_number'
           and p.is_leader=(members->(p.participant_order-1)->>'is_leader')::boolean) <> n then
      raise exception 'Registration session mismatch';
    end if;
    if t.upload_status in ('pending','upload_failed') then
      update teams set upload_status='uploading' where id=t.id returning * into strict t;
    end if;
  else
    available := check_registration_availability(team_label,
      array(select value->>'ctf_username' from jsonb_array_elements(members)),
      array(select value->>'email' from jsonb_array_elements(members)), tx);
    if (available->>'team_name_taken')::boolean then raise exception 'Team name already registered'; end if;
    if (available->>'transaction_id_taken')::boolean then raise exception 'Transaction ID already submitted'; end if;
    if jsonb_array_length(available->'taken_usernames')>0 then raise exception 'Username already registered'; end if;
    if jsonb_array_length(available->'taken_emails')>0 then raise exception 'Email already registered'; end if;

    insert into teams(registration_reference,team_name,team_category,team_size,college_name,
      leader_name,leader_email,leader_phone,transaction_id,expected_amount_inr,upload_status,
      idempotency_key,terms_accepted,privacy_policy_accepted,policy_accepted_at)
    values(p_input->>'reference',team_label,p_input->>'teamCategory',n,p_input->>'collegeName',
      leader->>'full_name',leader->>'email',leader->>'phone_number',tx,n*cfg.fee_per_participant_inr,
      'uploading',key_value,true,true,now()) returning * into strict t;
    insert into participants(team_id,full_name,ctf_username,college_name,phone_number,email,
      college_id_path,is_leader,participant_order)
    select t.id,m->>'full_name',m->>'ctf_username',m->>'college_name',m->>'phone_number',m->>'email',
      'pending:'||key_value||':'||idx,(m->>'is_leader')::boolean,idx
      from jsonb_array_elements(members) with ordinality as a(m,idx);
    update teams set leader_participant_id=(select id from participants where team_id=t.id and is_leader)
      where id=t.id;
    insert into payments(team_id,transaction_id,amount_inr,screenshot_path)
      values(t.id,tx,t.expected_amount_inr,'pending:'||key_value||':payment');
  end if;
  return jsonb_build_object('teamId',t.id,'resumed',resumed,'registrationReference',t.registration_reference,
    'teamCategory',t.team_category,'teamSize',t.team_size,'expectedAmountInr',t.expected_amount_inr,
    'uploadStatus',t.upload_status,'folderId',t.drive_folder_id,
    'participants',(select jsonb_agg(to_jsonb(m) order by participant_order) from
      (select id,full_name,ctf_username,participant_order,is_leader from participants where team_id=t.id) m),
    'uploadedDocuments',coalesce((select jsonb_agg(jsonb_build_object('document_type',document_type,
      'participant_id',participant_id)) from registration_documents where team_id=t.id
      and upload_status='uploaded' and drive_file_id is not null), '[]'::jsonb));
end $$;

-- Begin and commit are distinct transactions around the signed upload.
create or replace function public.registration_begin_document(p_doc jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  t teams;
  p participants;
  d registration_documents;
  kind text := p_doc->>'documentType';
  pid uuid := (p_doc->>'participantId')::uuid;
  k text := p_doc->>'idempotencyKey';
  expected text;
begin
  select * into strict t from teams where id=(p_doc->>'teamId')::uuid for update;
  perform registration_gate(false);
  if t.drive_folder_id is null or t.registration_status='rejected' or t.idempotency_key is null then
    raise exception 'Registration session mismatch';
  end if;
  if kind='college_id' then
    select * into p from participants where id=pid and team_id=t.id;
    if not found then raise exception 'Registration session mismatch'; end if;
  elsif kind not in ('payment_proof','additional_document') or pid is not null then
    raise exception 'Registration session mismatch';
  end if;
  expected := t.idempotency_key||':'||kind||coalesce(':'||pid::text,'');
  if k is distinct from expected then raise exception 'Registration session mismatch'; end if;

  select * into d from registration_documents where idempotency_key=k for update;
  if found then
    if d.team_id<>t.id or d.participant_id is distinct from pid or d.document_type<>kind
       or d.upload_status in ('replaced','deleted')
       or (d.upload_digest is not null and d.upload_digest<>p_doc->>'digest') then
      raise exception 'Registration session mismatch';
    end if;
    if d.upload_status='uploaded' and d.drive_file_id is not null then
      return jsonb_build_object('existing',to_jsonb(d));
    end if;
  end if;
  if t.upload_status not in ('uploading','upload_failed') then raise exception 'Registration Closed'; end if;
  if d.id is null then
    insert into registration_documents(registration_reference,team_id,participant_id,document_type,
      original_file_name,storage_file_name,mime_type,file_size,upload_status,idempotency_key,upload_digest)
    values(t.registration_reference,t.id,pid,kind,p_doc->>'original','pending',p_doc->>'mimeType',
      (p_doc->>'size')::bigint,'uploading',k,p_doc->>'digest');
  else
    update registration_documents set upload_status='uploading',last_error=null,
      upload_digest=p_doc->>'digest' where id=d.id;
  end if;
  return jsonb_build_object('registrationReference',t.registration_reference,'teamName',t.team_name,
    'driveFolderId',t.drive_folder_id,'participantName',p.full_name,'participantOrder',p.participant_order);
end $$;

create or replace function public.registration_store_document(p_team uuid,p_key text,p_meta jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  t teams;
  d registration_documents;
  path text;
begin
  select * into strict t from teams where id=p_team for update;
  select * into strict d from registration_documents
    where team_id=t.id and idempotency_key=p_key for update;
  if d.upload_status='uploaded' then
    if p_meta is not null and d.drive_file_id is distinct from (p_meta->>'fileId') then
      raise exception 'Registration session mismatch';
    end if;
    return to_jsonb(d);
  end if;
  if d.upload_status not in ('uploading','upload_failed') or t.upload_status not in ('uploading','upload_failed')
    then raise exception 'Registration session mismatch'; end if;
  if p_meta is null then
    update registration_documents set upload_status='upload_failed',last_error='Storage transfer failed'
      where id=d.id;
    update teams set upload_status='upload_failed' where id=t.id;
    return jsonb_build_object('failed',true);
  end if;
  if nullif(p_meta->>'fileId','') is null or t.drive_folder_id is null
     or (p_meta->>'parentFolderId') is distinct from t.drive_folder_id
     or (p_meta->>'mimeType') is distinct from d.mime_type
     or (p_meta->>'fileSize')::bigint is distinct from d.file_size then
    raise exception 'Document metadata mismatch';
  end if;
  update registration_documents set storage_file_name=p_meta->>'fileName',drive_file_id=p_meta->>'fileId',
    drive_parent_folder_id=t.drive_folder_id,upload_status='uploaded',last_error=null
    where id=d.id returning * into strict d;
  path := 'gdrive://'||d.drive_file_id;
  if d.document_type='college_id' then
    update participants set college_id_path=path where id=d.participant_id and team_id=t.id;
    if not found then raise exception 'Missing participant'; end if;
  elsif d.document_type='payment_proof' then
    update payments set screenshot_path=path where team_id=t.id;
    if not found then raise exception 'Missing payment'; end if;
  end if;
  return to_jsonb(d);
end $$;

create or replace function public.registration_complete(p_team uuid,p_key text)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  t teams;
  people jsonb;
  ack_key text;
  ack_status text;
begin
  perform pg_advisory_xact_lock(hashtext('cyra_registration_admission'));
  select * into strict t from teams where id=p_team for update;
  if t.idempotency_key is null or t.idempotency_key is distinct from p_key or t.registration_status='rejected'
    then raise exception 'Registration session mismatch'; end if;
  if t.upload_status not in ('payment_pending','payment_verified') then
    perform registration_gate(false);
  end if;
  select jsonb_agg(jsonb_build_object('full_name',p.full_name,'ctf_username',p.ctf_username,
    'college_name',p.college_name,'is_leader',p.is_leader) order by p.participant_order)
    into people from participants p where p.team_id=t.id and exists (
      select from registration_documents d where d.team_id=t.id and d.participant_id=p.id
      and d.document_type='college_id' and d.upload_status='uploaded'
      and d.drive_file_id is not null and p.college_id_path='gdrive://'||d.drive_file_id);
  if jsonb_array_length(people) is distinct from t.team_size or not exists (
      select from payments p join registration_documents d on d.team_id=p.team_id
      where p.team_id=t.id and d.document_type='payment_proof' and d.participant_id is null
      and d.upload_status='uploaded' and d.drive_file_id is not null
      and p.screenshot_path='gdrive://'||d.drive_file_id) then
    raise exception 'Registration incomplete';
  end if;
  if t.upload_status not in ('payment_pending','payment_verified') then
    if t.payment_status<>'pending_verification' or t.registration_status<>'pending_verification'
       then raise exception 'Registration session mismatch'; end if;
    update payments set verification_status='pending_verification'
      where team_id=t.id and verification_status='pending_verification';
    if not found then raise exception 'Missing pending payment'; end if;
    update teams set upload_status='payment_pending' where id=t.id;
    insert into registration_history(team_id,action,previous_status,new_status,notes,actor_email)
      values(t.id,'registration_submitted',t.upload_status||'|'||t.registration_status,
        'payment_pending|pending_verification','Stage 1 received. Awaiting finance verification.',t.leader_email);
  end if;
  ack_key := 'cyra-ack-'||t.id||'-'||t.registration_reference;
  insert into email_queue(team_id,email_type,recipient_email,idempotency_key)
    values(t.id,'registration_acknowledgement',t.leader_email,ack_key)
    on conflict (idempotency_key) do nothing;
  select status into strict ack_status from email_queue
    where team_id=t.id and idempotency_key=ack_key and email_type='registration_acknowledgement';
  return jsonb_build_object('team_id',t.id,'registration_reference',t.registration_reference,
    'team_name',t.team_name,'team_category',t.team_category,'team_size',t.team_size,
    'expected_amount_inr',t.expected_amount_inr,'payment_status',t.payment_status,
    'registration_status',t.registration_status,'leader_email',t.leader_email,'leader_name',t.leader_name,
    'participants',people,'acknowledgement_sent',ack_status='sent','acknowledgement_queued',true,
    'credentials_generated',0,'credentials_emails_sent',0,'credentials_emails_failed',0);
end $$;

-- Share the quota lock with the scheduled worker. Count in-flight jobs as reserved.
create or replace function public.registration_claim_mail(p_daily_limit int,p_batch_size int,p_ack_key text)
returns setof public.email_queue language plpgsql set search_path = public, pg_temp as $$
declare
  remaining int;
begin
  perform pg_advisory_xact_lock(hashtext('cyra_daily_email_queue_lock'));
  if (select outgoing_emails_enabled from event_config) is not true then return; end if;
  select greatest(0,p_daily_limit-count(*)) into remaining from email_queue
    where status='processing' or (status='sent' and sent_at>=date_trunc('day',now(),'UTC'));
  return query
    with picked as (
      select q.id from email_queue q where q.status='queued' and q.scheduled_for<=now()
        and (p_ack_key is null or
             (q.email_type='registration_acknowledgement' and q.idempotency_key=p_ack_key))
      order by q.created_at limit least(greatest(0,p_batch_size),remaining)
      for update skip locked
    )
    update email_queue e set status='processing',attempts=e.attempts+1
      from picked where e.id=picked.id returning e.*;
end $$;

create or replace function public.claim_daily_email_batch(p_daily_limit int default 90,p_batch_size int default 25)
returns setof public.email_queue language sql set search_path = public, pg_temp as $$
  select * from public.registration_claim_mail(p_daily_limit,p_batch_size,null);
$$;

do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'public.registration_gate(boolean)'::regprocedure,
    'public.registration_init(jsonb)'::regprocedure,
    'public.registration_begin_document(jsonb)'::regprocedure,
    'public.registration_store_document(uuid,text,jsonb)'::regprocedure,
    'public.registration_complete(uuid,text)'::regprocedure,
    'public.registration_claim_mail(int,int,text)'::regprocedure,
    'public.claim_daily_email_batch(int,int)'::regprocedure
  ] loop
    execute format('revoke execute on function %s from public,anon,authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;
commit;
