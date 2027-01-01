-- Requires 0014. One private routing decision per batch team. Absence means single.
begin;
create table public.registration_upload_batches (
  team_id uuid primary key references public.teams(id) on delete cascade,
  batch_id uuid not null unique default gen_random_uuid(),
  status text not null default 'needed' check (status in ('needed','in_progress','recovery','ready')),
  active_attempt uuid,
  claim_expires_at timestamptz,
  failure_code text check (failure_code in ('PARTIAL','REJECTED','FAILED','UNCERTAIN','COMMIT_PENDING','CONFLICT')),
  correlation_id uuid,
  confirmed jsonb not null default '{}'::jsonb check (jsonb_typeof(confirmed)='object' and octet_length(confirmed::text)<=4096),
  folder_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status='in_progress') = (active_attempt is not null and claim_expires_at is not null))
);
alter table public.registration_upload_batches enable row level security;
revoke all on public.registration_upload_batches from public, anon, authenticated, service_role;
grant select, insert, update on public.registration_upload_batches to service_role;
create trigger registration_batch_updated before update on public.registration_upload_batches
  for each row execute function public.set_updated_at();

-- A reservation may survive a team deletion. At most 903 estimated bytes per team
-- with six 128-character IDs. Keep replay headroom below the 340000-byte write guard.
create table public.registration_batch_budget (
  singleton boolean primary key default true check (singleton),
  admitted integer not null default 0 check (admitted between 0 and 300)
);
insert into public.registration_batch_budget default values;
alter table public.registration_batch_budget enable row level security;
revoke all on public.registration_batch_budget from public,anon,authenticated,service_role;
grant select,update on public.registration_batch_budget to service_role;

-- Extend the four 0014 entry points without changing their signatures or historical migration.
create or replace function public.registration_init(p_input jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  cfg event_config;
  t teams;
  members jsonb := p_input->'participants';
  n int := jsonb_array_length(members);
  leader jsonb;
  resumed boolean;
  batch_state text;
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
  -- Only assign a route on first admission, serialized by the original lock.
  if not resumed and n=4 and p_input->>'batchEligible'='true' then
    update registration_batch_budget set admitted=admitted+1 where singleton and admitted<300;
    if found then
      insert into registration_upload_batches(team_id) values(t.id);
    end if;
  end if;
  select status into batch_state from registration_upload_batches where team_id=t.id;
  return jsonb_build_object('uploadMode',case when batch_state is null then 'single' else 'batch-v1' end,
    'documentState',case when batch_state='in_progress' and exists(
      select from registration_upload_batches where team_id=t.id and claim_expires_at<=clock_timestamp()
    ) then 'recovery' else batch_state end,'teamId',t.id,'resumed',resumed,'registrationReference',t.registration_reference,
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
  if exists(select from registration_upload_batches where team_id=t.id) then
    if kind<>'additional_document' or t.drive_folder_id is null then
      raise exception 'Registration session mismatch';
    end if;
  end if;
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
    'batchFolder',exists(select from registration_upload_batches where team_id=t.id and status='ready'),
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
  if d.document_type<>'additional_document' and exists(select from registration_upload_batches where team_id=t.id) then
    raise exception 'Registration session mismatch';
  end if;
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
  if exists(select from registration_upload_batches where team_id=p_team and status<>'ready') then
    raise exception 'Registration incomplete';
  end if;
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

-- Lock order is team -> batch -> slot. No transaction spans an HTTP call.
create function public.registration_begin_batch(p_team uuid,p_key text,p_attempt uuid,p_documents jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  t teams;
  b registration_upload_batches;
  d registration_documents;
  item jsonb;
  pid uuid;
  kind text;
  slot text;
  manifest jsonb := '[]';
  i int;
begin
  select * into strict t from teams where id=p_team for update;
  select * into b from registration_upload_batches where team_id=p_team for update;
  if not found or t.idempotency_key is distinct from p_key or p_key is null or p_attempt is null
     or t.registration_status='rejected' then raise exception 'Registration session mismatch'; end if;
  if b.status='ready' then return jsonb_build_object('ready',true); end if;
  perform registration_gate(false);
  if t.upload_status not in ('uploading','upload_failed') or t.team_size<>4 or t.drive_folder_id is not null
     or (select count(*) from participants where team_id=p_team)<>4
     or not exists(select from payments where team_id=p_team and transaction_id=t.transaction_id
                   and verification_status='pending_verification')
     or jsonb_array_length(p_documents) is distinct from 5 then
    raise exception 'Registration session mismatch';
  end if;
  if b.status='in_progress' and b.claim_expires_at>clock_timestamp() then
    raise exception 'Batch busy';
  end if;

  for i in 1..5 loop
    pid := null;
    if i<5 then
      select id into strict pid from participants where team_id=p_team and participant_order=i;
    end if;
    kind := case when i<5 then 'college_id' else 'payment_proof' end;
    select value into strict item from jsonb_array_elements(p_documents)
      where value->>'documentType'=kind and (value->>'participantId')::uuid is not distinct from pid;
    if coalesce(item->>'digest','') !~ '^[0-9a-f]{64}$'
       or coalesce(item->>'mimeType','') not in ('image/png','image/jpeg','image/webp')
       or coalesce((item->>'size')::bigint,0) not between 1 and 2097152 then
      raise exception 'Invalid registration';
    end if;
    slot := p_key||':'||kind||coalesce(':'||pid::text,'');
    insert into registration_documents(team_id,registration_reference,participant_id,document_type,
      original_file_name,storage_file_name,mime_type,file_size,upload_digest,upload_status,idempotency_key)
    values(p_team,t.registration_reference,pid,kind,left(item->>'original',200),'pending',
      item->>'mimeType',(item->>'size')::bigint,item->>'digest','uploading',slot)
    on conflict(idempotency_key) do nothing;
    select * into strict d from registration_documents where idempotency_key=slot for update;
    if d.team_id<>p_team or d.participant_id is distinct from pid or d.document_type<>kind
       or d.upload_status<>'uploading' or d.drive_file_id is not null
       or d.mime_type<>item->>'mimeType' or d.file_size<>(item->>'size')::bigint
       or d.upload_digest is distinct from item->>'digest' then
      raise exception 'Registration session mismatch';
    end if;
    manifest := manifest || jsonb_build_array(jsonb_build_object('documentId',d.id,'participantId',pid));
  end loop;
  -- Outlast an uncertain execution. Only a new fenced claim can recover it.
  update registration_upload_batches set status='in_progress',active_attempt=p_attempt,
    claim_expires_at=clock_timestamp()+interval '7 minutes' where team_id=p_team;
  update teams set upload_status='uploading' where id=p_team and upload_status='upload_failed';
  return jsonb_build_object('ready',false,'batchId',b.batch_id,'registrationReference',t.registration_reference,
    'documents',manifest,'confirmed',b.confirmed,'correlationId',b.correlation_id,'folderId',b.folder_id);
end $$;

-- Accept only metadata confirmed against the original slot. This helper is shared by
-- partial receipt storage and final commit, never by the public individual uploader.
create function public.registration_batch_receipts(p_team uuid,p_prior jsonb,p_files jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  f jsonb;
  d registration_documents;
  result jsonb := p_prior;
  expected text;
  seen uuid[] := '{}';
begin
  if jsonb_array_length(p_files)>5 then raise exception 'Document metadata mismatch'; end if;
  for f in select value from jsonb_array_elements(p_files) loop
    select * into strict d from registration_documents where team_id=p_team and id=(f->>'documentId')::uuid
      and upload_status='uploading' and document_type in ('college_id','payment_proof') for update;
    if d.document_type='college_id' then
      select 'participant-0'||participant_order||'-id' into strict expected from participants
        where team_id=p_team and id=d.participant_id;
    else
      expected := 'payment-proof';
    end if;
    expected := expected||case d.mime_type when 'image/jpeg' then '.jpg' when 'image/webp' then '.webp' else '.png' end;
    if coalesce(f->>'status','') not in ('created','already_exists') or d.id=any(seen) or (f->>'filename') is distinct from expected
       or (f->>'sha256') is distinct from d.upload_digest or (f->>'mimeType') is distinct from d.mime_type
       or (f->>'sizeBytes')::bigint is distinct from d.file_size
       or coalesce(f->>'fileId','') !~ '^[A-Za-z0-9_-]{10,128}$'
       or (result ? d.id::text and result->>d.id::text<>f->>'fileId') then
      raise exception 'Document metadata mismatch';
    end if;
    seen := array_append(seen,d.id);
    result := result || jsonb_build_object(d.id::text,f->>'fileId');
  end loop;
  if (select count(*)<>count(distinct value) from jsonb_each_text(result)) then
    raise exception 'Document metadata mismatch';
  end if;
  return result;
end $$;

create function public.registration_fail_batch(p_team uuid,p_batch uuid,p_attempt uuid,p_code text,
  p_correlation uuid,p_folder text,p_files jsonb)
returns boolean language plpgsql set search_path = public, pg_temp as $$
declare b registration_upload_batches;
begin
  perform 1 from teams where id=p_team for update;
  select * into strict b from registration_upload_batches where team_id=p_team and batch_id=p_batch for update;
  if b.status<>'in_progress' or b.active_attempt is distinct from p_attempt then return false; end if;
  if p_code not in ('PARTIAL','REJECTED','FAILED','UNCERTAIN','COMMIT_PENDING','CONFLICT') or
    (p_folder is not null and (p_folder !~ '^[A-Za-z0-9_-]{10,128}$' or jsonb_array_length(p_files)<>5
      or (b.folder_id is not null and b.folder_id<>p_folder))) then
    raise exception 'Document metadata mismatch';
  end if;
  update registration_upload_batches set status='recovery', active_attempt=null,claim_expires_at=null,
    failure_code=p_code,correlation_id=coalesce(p_correlation,b.correlation_id),folder_id=coalesce(p_folder,b.folder_id),
    confirmed=registration_batch_receipts(p_team,b.confirmed,p_files)
    where team_id=p_team;
  update teams set upload_status='upload_failed' where id=p_team and upload_status='uploading';
  return true;
end $$;

create function public.registration_commit_batch(p_team uuid,p_batch uuid,p_attempt uuid,p_correlation uuid,
  p_folder text,p_files jsonb)
returns boolean language plpgsql set search_path = public, pg_temp as $$
declare
  t teams;
  b registration_upload_batches;
  receipt jsonb;
  d registration_documents;
  f jsonb;
  path text;
begin
  select * into strict t from teams where id=p_team for update;
  select * into strict b from registration_upload_batches where team_id=p_team and batch_id=p_batch for update;
  if b.status='ready' then
    -- No mutation on duplicate commit or after an administrator replaces a file.
    return b.folder_id=p_folder and jsonb_array_length(p_files)=5 and
      (select jsonb_object_agg(value->>'documentId',value->>'fileId') from jsonb_array_elements(p_files))=b.confirmed;
  end if;
  if b.status<>'in_progress' or b.active_attempt is distinct from p_attempt or t.upload_status<>'uploading'
     or t.registration_status<>'pending_verification' or t.payment_status<>'pending_verification'
     or t.team_size<>4 or (select count(*) from participants where team_id=p_team)<>4
     or jsonb_array_length(p_files) is distinct from 5 or coalesce(p_folder,'') !~ '^[A-Za-z0-9_-]{10,128}$'
     or (b.folder_id is not null and b.folder_id<>p_folder)
     or (t.drive_folder_id is not null and t.drive_folder_id<>p_folder) then
    raise exception 'Registration session mismatch';
  end if;
  receipt := registration_batch_receipts(p_team,b.confirmed,p_files);
  if (select count(*) from jsonb_each_text(receipt))<>5 or exists(
    select from jsonb_each_text(receipt) where value=p_folder) then raise exception 'Document metadata mismatch'; end if;
  for f in select value from jsonb_array_elements(p_files) loop
    update registration_documents set storage_file_name=f->>'filename',drive_file_id=f->>'fileId',
      drive_parent_folder_id=p_folder,upload_status='uploaded',last_error=null,uploaded_at=now()
      where team_id=p_team and id=(f->>'documentId')::uuid and upload_status='uploading'
      returning * into strict d;
    path := 'gdrive://'||d.drive_file_id;
    if d.document_type='college_id' then
      update participants set college_id_path=path where id=d.participant_id and team_id=p_team;
    else
      update payments set screenshot_path=path where team_id=p_team and verification_status='pending_verification'
        and transaction_id=t.transaction_id and d.participant_id is null;
    end if;
    if not found then raise exception 'Registration session mismatch'; end if;
  end loop;
  if (select count(*) from participants p join registration_documents linked on linked.participant_id=p.id
      and linked.team_id=p_team and linked.document_type='college_id' and linked.upload_status='uploaded'
      and p.college_id_path='gdrive://'||linked.drive_file_id where p.team_id=p_team)<>4
    or not exists(select from registration_documents where team_id=p_team and document_type='payment_proof'
      and upload_status='uploaded' and drive_parent_folder_id=p_folder) then
    raise exception 'Registration incomplete';
  end if;
  update registration_upload_batches set status='ready',confirmed=receipt,folder_id=p_folder,
    correlation_id=p_correlation,active_attempt=null,claim_expires_at=null,failure_code=null where team_id=p_team;
  update teams set drive_folder_id=p_folder where id=p_team;
  return true;
end $$;
-- Re-check the current active documents, including an authorized replacement.
create function public.registration_batch_finalized(p_team uuid)
returns boolean language sql stable set search_path=public,pg_temp as $$
  select exists (
    select from teams t join registration_upload_batches b on t.id=b.team_id
    where t.id=p_team and b.status='ready' and b.folder_id=t.drive_folder_id
    and t.upload_status in ('payment_pending','payment_verified')
    and t.team_size=(select count(*) from participants p where p.team_id=t.id and exists(
      select from registration_documents d where d.team_id=t.id and d.participant_id=p.id
        and d.document_type='college_id' and d.upload_status='uploaded'
        and d.drive_parent_folder_id=b.folder_id and p.college_id_path='gdrive://'||d.drive_file_id))
    and exists(select from payments pay join registration_documents d on d.team_id=pay.team_id
      where pay.team_id=t.id and pay.screenshot_path='gdrive://'||d.drive_file_id
        and d.upload_status='uploaded' and d.document_type='payment_proof'
        and d.participant_id is null and d.drive_parent_folder_id=b.folder_id)
  )
$$;
revoke all on function public.registration_batch_finalized(uuid) from public,anon,authenticated;
grant execute on function public.registration_batch_finalized(uuid) to service_role;

-- Privileged finance approval runs only after explicit admin authorization.
create function public.registration_review_batch(p_team uuid,p_admin uuid,p_payment text,p_registration text,p_notes text)
returns boolean language plpgsql set search_path=public,pg_temp as $$
declare
  t teams;
  reviewer admin_users;
  confirming boolean := p_payment='approved' and p_registration='approved';
begin
  select * into strict reviewer from admin_users where id=p_admin and is_active;
  select * into strict t from teams where id=p_team for update;
  perform 1 from registration_upload_batches where team_id=p_team for update;
  if not found or not registration_batch_finalized(p_team)
     or (confirming and t.registration_status='rejected')
     or (p_registration='approved' and p_payment<>'approved') then
    raise exception 'Registration incomplete';
  end if;
  if confirming and t.payment_status='approved' and t.registration_status='approved' then return true; end if;
  update payments set verification_status=p_payment, verification_notes=p_notes,
    verified_by=p_admin,verified_at=now() where team_id=p_team and transaction_id=t.transaction_id;
  if not found then raise exception 'Missing payment'; end if;
  update teams set payment_status=p_payment,registration_status=p_registration,
    upload_status=case when p_payment='approved' then 'payment_verified'
      when p_payment='pending_verification' then 'payment_pending' else upload_status end,
    review_notes=p_notes,reviewed_by=p_admin,reviewed_at=now() where id=p_team;
  update registration_documents set verification_status=case p_payment when 'approved' then 'verified'
    when 'rejected' then 'rejected' else 'pending' end, verified_by=p_admin,verified_at=now()
    where team_id=p_team and document_type='payment_proof' and upload_status='uploaded';
  if not found then raise exception 'Missing proof'; end if;
  insert into registration_history(team_id,action,previous_status,new_status,notes,actor_id,actor_email)
    values(p_team,case when confirming then 'payment_confirmed' else 'admin_review' end,
      'payment:'||t.payment_status||'|reg:'||t.registration_status,
      'payment:'||p_payment||'|reg:'||p_registration,p_notes,p_admin,reviewer.email);
  return true;
end $$;
revoke all on function public.registration_review_batch(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.registration_review_batch(uuid,uuid,text,text,text) to service_role;

-- Protect against an old handler linking a second folder and against early finance
-- approval, including the legacy authenticated review function.
create function public.registration_batch_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare b registration_upload_batches;
begin
  if tg_table_name='email_queue' then
    if new.email_type='registration_acknowledgement' and exists(
      select from registration_upload_batches b1 join teams t on t.id=b1.team_id
      where t.id=new.team_id and (not registration_batch_finalized(t.id)
        or new.recipient_email is distinct from t.leader_email)
    ) then raise exception 'Registration incomplete'; end if;
    return new;
  end if;
  if tg_table_name='payments' then
    if new.verification_status='approved' and exists(
      select from registration_upload_batches b1 join teams t on t.id=b1.team_id
      where t.id=new.team_id and not registration_batch_finalized(t.id)
    ) then raise exception 'Registration incomplete'; end if;
    return new;
  end if;
  select * into b from registration_upload_batches where team_id=old.id;
  if tg_op='DELETE' then
    if found and b.status in ('in_progress','recovery') then raise exception 'Batch busy'; end if;
    return old;
  end if;
  if found then
    if new.drive_folder_id is distinct from old.drive_folder_id and
       (b.status<>'ready' or new.drive_folder_id is distinct from b.folder_id) then
      raise exception 'Registration session mismatch';
    end if;
    if ((new.payment_status='approved' and old.payment_status<>'approved')
       or (new.registration_status='approved' and old.registration_status<>'approved'))
       and not registration_batch_finalized(old.id) then
      raise exception 'Registration incomplete';
    end if;
    if b.status<>'ready' and new.upload_status in ('submitted','payment_pending','payment_verified') then
      raise exception 'Registration incomplete';
    end if;
  end if;
  return new;
end $$;
create trigger batch_ack_guard before insert on public.email_queue
  for each row execute function public.registration_batch_guard();
create trigger batch_team_guard before update or delete on public.teams
  for each row execute function public.registration_batch_guard();
create trigger batch_payment_guard before update of verification_status on public.payments
  for each row execute function public.registration_batch_guard();
revoke all on function public.registration_batch_guard() from public,anon,authenticated;

do $$
declare fn regprocedure;
begin
  foreach fn in array array[
    'public.registration_init(jsonb)'::regprocedure,
    'public.registration_begin_document(jsonb)'::regprocedure,
    'public.registration_store_document(uuid,text,jsonb)'::regprocedure,
    'public.registration_complete(uuid,text)'::regprocedure,
    'public.registration_begin_batch(uuid,text,uuid,jsonb)'::regprocedure,
    'public.registration_batch_receipts(uuid,jsonb,jsonb)'::regprocedure,
    'public.registration_fail_batch(uuid,uuid,uuid,text,uuid,text,jsonb)'::regprocedure,
    'public.registration_commit_batch(uuid,uuid,uuid,uuid,text,jsonb)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;
commit;
