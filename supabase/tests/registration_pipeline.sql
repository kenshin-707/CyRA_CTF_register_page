-- Run only in a disposable fixture populated with one synthetic event.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists(select from teams) or current_setting('listen_addresses') <> '' then
    raise exception 'Expected empty local socket-only database';
  end if;
end $$;
set local role service_role;
create function pg_temp.fixture(n int, prefix text) returns jsonb language sql as $$
  select jsonb_build_object('teamName',prefix,'idempotencyKey','session-'||prefix,
    'reference','reference-'||prefix,'collegeName','Test College','teamCategory','external',
    'transactionId',lpad((ascii(prefix)*10+n)::text,12,'0'),'acceptedTermsAndPrivacy',true,
    'participants',(select jsonb_agg(jsonb_build_object('full_name','Test '||i,
        'email',prefix||i||'@example.invalid','phone_number','+910000000000','college_name','Test College',
        'ctf_username',prefix||i,'is_leader',i=1)) from generate_series(1,n) i))
$$;

create function pg_temp.must_fail(command text, expected text) returns void language plpgsql as $$
begin
  begin
    execute command;
  exception when others then
    if position(expected in sqlerrm)>0 then return; end if;
    raise;
  end;
  raise exception 'Expected refusal: %',expected;
end $$;

do $$
declare
  input jsonb;
  r jsonb;
  team uuid;
  member uuid;
  other_member uuid;
  k text;
  key_value text;
  doc jsonb;
  meta jsonb;
  n int;
  a jsonb;
begin
  assert not has_function_privilege('anon','registration_init(jsonb)','execute');
  assert not has_function_privilege('authenticated','registration_store_document(uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','register_team(text,text,text,text,text,jsonb)','execute');
  update event_config set registration_open=false,closure_reason='manual_closed';
  perform pg_temp.must_fail('select registration_init(pg_temp.fixture(1,''a''))','Registration Closed');
  update event_config set registration_open=true,closure_reason='open',registration_closes_at=now()-interval '1 day';
  perform pg_temp.must_fail('select registration_init(pg_temp.fixture(1,''a''))','Registration Closed');
  update event_config set registration_closes_at=now()+interval '1 day',outgoing_emails_enabled=true;
  foreach n in array array[1,2,3,4] loop
    input:=pg_temp.fixture(n,chr(97+n));
    k:=input->>'idempotencyKey';
    r:=registration_init(input);
    team:=(r->>'teamId')::uuid;
    assert jsonb_array_length(r->'participants')=n;
    assert (registration_init(input)->>'resumed')::boolean;
    assert (select count(*) from payments where team_id=team)=1;
    update teams set drive_folder_id='folder-'||n where id=team;
    perform pg_temp.must_fail(format('select registration_complete(%L,%L)',team,k),'incomplete');
    for i in 1..n+1 loop
      member:=(r->'participants'->(i-1)->>'id')::uuid;
      key_value:=k||case when member is null then ':payment_proof' else ':college_id:'||member end;
      doc:=jsonb_build_object('teamId',team,'participantId',member,'documentType',
        case when member is null then 'payment_proof' else 'college_id' end,
        'original','fixture.jpg','mimeType','image/jpeg','size',400,'digest','digest','idempotencyKey',key_value);
      perform pg_temp.must_fail(format('select registration_begin_document(%L)',doc||'{"idempotencyKey":"wrong"}'::jsonb),'session mismatch');
      if other_member is not null then
        perform pg_temp.must_fail(format('select registration_begin_document(%L)',
          doc||jsonb_build_object('participantId',other_member,'idempotencyKey',k||':college_id:'||other_member)),'session mismatch');
      end if;
      perform registration_begin_document(doc);
      perform registration_store_document(team,key_value,null);
      assert (registration_init(input)->>'resumed')::boolean;
      perform registration_begin_document(doc);
      meta:=jsonb_build_object('fileId','file-'||n||'-'||i,'fileName','test.jpg',
        'fileSize',400,'mimeType','image/jpeg','parentFolderId','folder-'||n);
      perform pg_temp.must_fail(format('select registration_store_document(%L,%L,%L)',team,key_value,
        meta||'{"parentFolderId":"other"}'::jsonb),'metadata mismatch');
      assert (select upload_status from registration_documents where idempotency_key=key_value)='uploading';
      perform registration_store_document(team,key_value,meta);
      assert registration_begin_document(doc)->'existing'->>'drive_file_id'=meta->>'fileId';
      perform registration_store_document(team,key_value,meta);
    end loop;
    other_member:=(r->'participants'->0->>'id')::uuid;
    perform pg_temp.must_fail(format('select registration_complete(%L,''wrong'')',team),'session mismatch');
    a:=registration_complete(team,k);
    assert a->>'registration_status'='pending_verification';
    assert a->>'payment_status'='pending_verification';
    perform registration_complete(team,k);
    assert (select count(*) from registration_history where team_id=team)=1;
    assert (select count(*) from email_queue where team_id=team and recipient_email=input->'participants'->0->>'email')=1;
  end loop;
  assert not exists(select from ctf_credentials);
  input:=pg_temp.fixture(1,'z');
  perform pg_temp.must_fail(format('select registration_init(%L)',input||'{"teamName":"b"}'::jsonb),'Team name');
  perform pg_temp.must_fail(format('select registration_init(%L)',input||jsonb_build_object('transactionId',pg_temp.fixture(1,'b')->>'transactionId')),'Transaction ID');
  perform pg_temp.must_fail(format('select registration_init(%L)',jsonb_set(input,'{participants,0,email}','"B1@example.invalid"')),'Email');
  perform pg_temp.must_fail(format('select registration_init(%L)',jsonb_set(input,'{participants,0,ctf_username}','"B1"')),'Username');
  select idempotency_key into key_value from email_queue where team_id=team;
  update event_config set outgoing_emails_enabled=false;
  assert (select count(*) from registration_claim_mail(1,1,key_value))=0;
  update event_config set outgoing_emails_enabled=true;
  assert (select team_id from registration_claim_mail(1,1,key_value))=team;
  assert (select count(*) from registration_claim_mail(90,1,key_value))=0;
  assert (select count(*) from claim_daily_email_batch(1,5))=0;
end $$;
rollback;
