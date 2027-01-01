"""Disposable socket-only PostgreSQL. No clients, secrets or services outside this fixture."""
from pathlib import Path
import concurrent.futures, subprocess, tempfile, os, json, re
root=Path(__file__).resolve().parents[1]
files=root/'supabase/fresh'
pg=Path(os.getenv('PG_BIN','/usr/lib/postgresql/18/bin'))
env={'PATH':os.environ['PATH'],'LC_ALL':'C'}
def run(cmd,**kw):
 return subprocess.run(cmd,cwd=root,env=env,check=True,text=True,**kw)
def sql(s,fail=None,role='postgres'):
 p=subprocess.run([pg/'psql','-XAtq','-v','ON_ERROR_STOP=1','-h',sock,'-U','postgres','postgres'],env=env,
     input=f'set role {role};\n'+s,text=True,capture_output=True)
 if fail:
  assert p.returncode and fail in p.stderr,p.stderr
 else: assert not p.returncode,p.stderr
 return p.stdout.strip()
def script(n):return next(files.glob('000'+str(n)+'*')).read_text()
def install():
 sql("""create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
 grant usage on schema auth to authenticated;
 alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
 alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
 insert into auth.users values('00000000-0000-4000-8000-000000000001','admin@example.invalid',now());""")
 sql(script(1));sql(script(2))
 # Never execute local operator identifiers in a disposable database.
 setup,count=re.subn(r"declare uid uuid:='[^']*'; mail text:='[^']*';",
   "declare uid uuid:='00000000-0000-4000-8000-000000000001'; mail text:='<SUPABASE_AUTH_EMAIL>';",script(3))
 assert count==1, 'Review the admin setup fixture declaration'
 sql(setup,'Confirmed Auth')
 sql(setup.replace('<SUPABASE_AUTH_EMAIL>','admin@example.invalid'))
 checks=sql('begin read only;\n'+script(4)+'\nrollback;').splitlines()
 assert len(checks)==33 and all(c.endswith('|t') for c in checks),checks
 print('Installation and',len(checks),'read-only checks passed')
def service(s,fail=None):return sql(s,fail,'service_role')
def parallel(fn,items):
 with concurrent.futures.ThreadPoolExecutor(12) as workers:return list(workers.map(fn,items))
def admission(i,n=1,user=None,email=None):
 college='Sree Sakthi Engineering College' if i%2 else 'Example Institute'
 members=[dict(full_name='Offline Sample',ctf_username=user or f'user{i}_{j}',email=email or f'{i}_{j}@example.invalid',
    phone_number='+919000000000',college_name=college,is_leader=j==0) for j in range(n)]
 payload=dict(teamName=f'Team {i}',teamCategory='internal' if i%2 else 'external',collegeName=college,
   acceptedTermsAndPrivacy=True,participants=members)
 return f"select pdf_admit('{i:064x}','{json.dumps(payload)}',repeat('c',64));"
def verify():
 for role in ['anon','authenticated']:
  for tab in ['payment_events','pdf_orders','ctf_credentials','email_queue']:
   sql('select * from '+tab,'permission denied',role)
  sql("select pdf_record_payment('x','e','p',200,'INR','captured')",'permission denied',role)
  sql(admission(1),'permission denied',role)
 service("update pdf_orders set paid_at=now()",'permission denied')
 service(admission(1),'Registration closed')
 migration=(root/'supabase/updates/0001_event_schedule.sql').read_text()
 # Exercise an edited timeline before testing an untouched installation.
 cards=[dict(key=k,date=d,start_time=t,title=k) for k,d,t in [
    ('registration_opens','2032-01-02','00:05'),('registration_closes','2032-01-03','22:05'),
    ('online_qualifiers_start','2032-01-04','18:00'),('online_qualifiers_end','2032-01-05','19:00'),
    ('offline_finals','2032-01-06','10:00'),('award_ceremony','2032-01-06','18:00')]]
 probe=migration.replace('begin;',f"""begin;
 update event_config set timeline_events='{json.dumps(cards)}';""",1).replace('commit;',"""
 select registration_opens_at='2032-01-01T18:35Z' and registration_closes_at='2032-01-03T22:05:59+05:30'
 and finals_end_at='2032-01-06T18:00+05:30' and timeline_events->0->>'title'='registration_opens'
 and not (timeline_events->0 ? 'date') from event_config;
 rollback;""")
 assert sql(probe)=='t'
 sql(migration)
 sql(admission(1),'permission denied','anon')
 sql(admission(1),'permission denied','authenticated')
 assert sql("select not registration_open and closure_reason='manual_closed' and not outgoing_emails_enabled from event_config")=='t'
 sql("update event_config set timeline_events='[{\"date\":\"bad\"}]'","timeline_metadata_only")
 sql("update event_config set registration_opens_at=registration_closes_at","schedule_order")
 sql("update event_config set registration_opens_at=now()+interval '1 hour',registration_closes_at=now()+interval '1 day',qualifiers_start_at=now()+interval '2 days',qualifiers_end_at=now()+interval '3 days',finals_start_at=current_date+5+time '02:00',finals_end_at=current_date+5+time '03:00',award_ceremony_start_at=current_date+5+time '03:00',award_ceremony_end_at=current_date+5+time '04:00',registration_open=true,closure_reason='open'")
 service(admission(1),'Registration closed')
 sql("update event_config set registration_opens_at=now()-interval '2 hours',registration_closes_at=now()-interval '1 hour'")
 service(admission(1),'Registration closed')
 sql("update event_config set registration_closes_at=now()+interval '1 day'")
 print('Schedule migration, closure preservation, opening and deadline passed')
 ids=parallel(lambda i:service(admission(i)),list(range(1,13))+[1,1])
 assert len(set(ids))==12
 assert service("select bool_and(registration_reference ~ '^CYRA-2027-[0-9A-F]{6}$') from teams")=='t'
 service(admission(13,user='USER1_0'),'participant_username')
 service(admission(14,email='1_0@EXAMPLE.INVALID'),'participant_email')
 assert service("select check_registration_availability(null,array['USER1_0'],array[]::text[])->'taken_usernames'")=='["user1_0"]'
 assert sql('select count(*) from teams',role='authenticated')=='0'
 admin="set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';"
 assert sql(admin+'select count(*) from teams',role='authenticated')=='12'
 sql(admin+"select cyra_set_active(auth.uid(),false)",'Cannot change own','authenticated')
 sql("select cyra_set_active(gen_random_uuid(),false)",'no rows','authenticated')
 sql("""insert into auth.users values('00000000-0000-4000-8000-000000000002','review@example.invalid',now());
 insert into admin_users(id,email,full_name,role) select id,email,'Review','reviewer' from auth.users where email='review@example.invalid'""")
 reviewer=admin.replace('0001','0002')
 sql(reviewer+"select cyra_set_active(gen_random_uuid(),false)",'no rows','authenticated')
 sql(admin+"select cyra_set_active('00000000-0000-4000-8000-000000000002',false)",role='authenticated')
 assert sql(reviewer+'select count(*) from teams',role='authenticated')=='0'
 assert service("select count(*) from admin_audit_logs where action='admin.access'")=='1'
 sql("update admin_users set is_active=false")
 assert sql(admin+'select count(*) from teams',role='authenticated')=='0'
 sql("update admin_users set is_active=true where role='super_admin'")
 print('Role boundaries, concurrent registrations, normalized uniqueness passed')
 def payment(i):
  return f"select pdf_record_payment((select reference from pdf_orders where session_hash='{i:064x}'),'event{i}','payment{i}',200,'INR','captured')"
 def transfer(i):
  return f"select pdf_transfer('{i:064x}',repeat('d',64),10)"
 def claim_id(i):
  return f"select pdf_begin_bound('{i:064x}',repeat('d',64),10,repeat('c',64),123)"
 for role in ['anon','authenticated','service_role']:
  sql('select * from cyra_private.pdf_drive_ids','permission denied',role)
  if role!='service_role':sql(claim_id(1),'permission denied',role)
 service(claim_id(1),'no rows')
 service(transfer(1),'no rows')
 service(payment(1).replace('200','250'),'Payment mismatch')
 service(payment(1).replace("'event1','payment1'","'failure','attempt'").replace('captured','failed'))
 service(transfer(1),'no rows')
 assert parallel(lambda i:service(payment(i)),list(range(1,13))+[1,1]).count('t')==12
 service(payment(1).replace("'event1','payment1'","'other','other'"),'Already paid')
 service(transfer(1).replace(',10)',',11)'),'Invalid ceiling')
 assert sum(bool(x) for x in parallel(lambda i:service(transfer(i)),range(1,13)))==10
 assert sql("select count(*) from cyra_private.permits")=='10'
 sql("update cyra_private.permits set expires_at=now()-interval '1 second'")
 token=service(transfer(1))
 bind=f"select pdf_bind_storage('{1:064x}','{token}',repeat('d',64),repeat('c',64),'offline_file_1',123)"
 service(bind)
 service(bind.replace('file_1','file_2'),'Invalid storage binding')
 sql("update pdf_orders set reserved_id='offline_file_2' where reserved_id is not null",'Immutable PDF identity')
 repair="select pdf_reconcile_storage(session_hash,attempted_at,digest,storage_target,reserved_id,123) from pdf_orders where reserved_id is not null"
 service(repair.replace('123','124'),'no rows')
 service(repair.replace('attempted_at',"attempted_at-interval '1 second'"),'no rows')
 assert service(repair)=='t'
 token=service(transfer(2))
 service(f"select pdf_bind_storage('{2:064x}','{token}',repeat('d',64),repeat('c',64),'offline_file_2',123)")
 assert service(transfer(2)[:-1]+f",'{token}','offline_file_2')")==token
 print('Capture, conflict, replay, ten concurrent permits, receipt and recovery passed')
 batch="select cyra_private.import_pdf_ids(repeat('c',64),array(select 'offline_bound_'||i from generate_series(1,9)i))"
 assert sql(batch)=='9'
 service(claim_id(3).replace("repeat('c'","repeat('b'"),'no rows')
 count="select pdf_unused_count(repeat('c',64))"
 assert service(count)=='9'
 grants=parallel(lambda i:service(claim_id(i)),list(range(3,13))+[3,3])
 assert grants.count('')==2
 rows=[json.loads(x) for x in grants if x]
 assert len(set(x['file'] for x in rows if x['file']))==9
 assert sum(x['empty'] for x in rows)==1 and service(count)=='0'
 assert sql('select count(*) from cyra_private.permits')=='10'
 sql(batch,'Invalid Drive batch')
 empty=next(x for x in rows if x['empty'])
 key=sql(f"select session_hash from pdf_orders o join cyra_private.permits p on p.team=o.team_id where p.token='{empty['token']}'")
 assert service(f"select pdf_bind_storage('{key}','{empty['token']}',repeat('d',64),repeat('c',64),'offline_fallback',123)")=='offline_fallback'
 original=sql(f"select reserved_id from pdf_orders where session_hash='{3:064x}'")
 run([pg/'pg_ctl','-D',data,'-l',sock/'pg.log','-m','fast','-w','restart'])
 sql("update cyra_private.permits set expires_at=now()-interval '1 second'")
 service(claim_id(3).replace(',123)',',124)'),'Invalid storage binding')
 restored=json.loads(service(claim_id(3)))
 assert restored['file']==original and not restored['empty']
 assert service(repair+f" and session_hash='{3:064x}'")=='t'
 lease=f"select pdf_claim_issuance('{1:064x}')"
 assert sorted(parallel(service,[lease]*4))==['f','f','f','t']
 print('Parallel allocation, fallback, exhaustion, database restart, same-ID repair, issuance lock passed')
 # Exercise actual backend crypto with an ephemeral key. No secrets in the fixture output.
 js="""import {encryptPassword,decryptPassword,generateSecurePassword} from './services/credential-service/dist/security/crypto.js';
 import {randomBytes} from 'node:crypto';
 const k={v1:randomBytes(32)}, pw=generateSecurePassword(20), x=encryptPassword(pw,k,'v1');
 if(decryptPassword(x.encryptedPassword,k,'v1')!==pw) throw Error();
 console.log(JSON.stringify(x))"""
 payload=json.loads(run(['node','--input-type=module','-e',js],capture_output=True).stdout)
 payload['id']=service(f"select id from participants where team_id='{ids[0]}'")
 finish=f"select pdf_finish('{1:064x}','[{json.dumps(payload)}]')"
 service(f"select pdf_finish('{1:064x}','[]')",'Wrong roster')
 assert sorted(parallel(service,[finish]*4))==['f','f','f','t']
 assert service('select count(*) from ctf_credentials')=='1'
 service("update ctf_credentials set encrypted_password='invalid'",'permission denied')
 service("insert into credential_export_audit_logs(exported_by,exporter_email,export_reason,record_count) select id,email,'offline audit',1 from admin_users where is_active")
 assert sql(admin+'select count(*) from credential_export_audit_logs',role='authenticated')=='1'
 service("delete from credential_export_audit_logs",'permission denied')
 assert service('select count(*) from email_queue')=='1'
 claim='select claim_confirmation(1)'
 assert not service(claim)
 for role in ['anon','authenticated']:sql(claim,'permission denied',role)
 service('select * from claim_daily_email_batch(1,10)','permission denied')
 service("update email_queue set status='sent'",'permission denied')
 service('update event_config set outgoing_emails_enabled=true')
 def claimed():
  rows=[r for r in parallel(service,[claim]*5) if r]
  assert len(rows)==1
  q=json.loads(rows[0])
  assert len(q['team']['names'])==1 and q['team']['to']==service('select recipient_email from email_queue')
  return f"select finish_confirmation('{q['id']}','{q['token']}',"
 finish_mail=claimed()
 assert service(finish_mail+"'deferred')")=='deferred'
 assert not service(claim)
 assert service('select attempts from email_queue')=='0'
 # Advance only fixture time. Keep the delivery transition guard active.
 def advance():
  sql("update email_queue set scheduled_for=now()-interval '1 minute' where status='deferred'")
 advance()
 for attempt in range(5):
  finish_mail=claimed()
  assert service(finish_mail+"'retry')")==('queued' if attempt<4 else 'failed')
  assert not service(claim)
  assert service("select scheduled_for > now()+interval '1 minute' from email_queue")=='t'
  if attempt<4:
   sql("update email_queue set status='deferred', scheduled_for=now()-interval '1 minute'")
 assert service("select retry_confirmations()")=='1'
 finish_mail=claimed()
 assert service(finish_mail+"'uncertain')")=='uncertain'
 service(finish_mail+"'sent')",'no rows')
 assert service("select retry_confirmations()")=='0' and not service(claim)
 assert service("select confirm_receipt(id) from email_queue")=='t'
 assert service("select confirm_receipt(id) from email_queue")=='f'
 assert service("select get_email_queue_summary(1)->>'remaining_today'")=='0'
 print('Confirmation-only queue, concurrent claims, quota deferral, retries, fencing and uncertainty passed')
 assert service("select get_email_queue_summary(1)->>'sent_today'")=='1'
 assert service("select get_admin_dashboard_summary()->>'approved_registrations'")=='1'
 print('Encrypted one-time issuance, confirmation queue, retry, cap and dashboard passed')
 sql("""insert into teams(registration_reference,team_name,team_category,team_size,college_name,
 leader_name,leader_email,leader_phone,transaction_id,expected_amount_inr,terms_accepted,privacy_policy_accepted)
 select 'CYRA-2027-'||lpad(upper(to_hex(i)),6,'0'),'capacity'||i,'external',1,'Fixture','Leader','offline@example.invalid','000','ref'||i,200,true,true
 from generate_series(1,2100) i where not exists(select from teams where registration_reference='CYRA-2027-'||lpad(upper(to_hex(i)),6,'0')) limit 1987""")
 def last(i):
  try:return bool(service(admission(i,4)))
  except AssertionError as err:
   assert 'Registration closed' in str(err)
   return False
 assert sum(parallel(last,[101,102,103]))==1
 assert service("select get_admin_dashboard_summary()->>'total_participants'")=='2003'
 print('Last whole team wins at 1999, subsequent admission blocked')

with tempfile.TemporaryDirectory(dir=root,prefix='.fresh-') as d:
 sock=Path(d);data=sock/'data'
 run([pg/'initdb','-U','postgres','-D',data,'-A','trust','--no-locale','-E','UTF8'],stdout=subprocess.DEVNULL)
 try: run([pg/'pg_ctl','-D',data,'-l',sock/'pg.log','-o',f"-h '' -k {sock} -F",'-w','start'])
 except Exception: print((sock/'pg.log').read_text());raise
 try:
  install()
  sql((root/'supabase/updates/0005_pdf_inventory.sql').read_text())
  checks=sql((root/'supabase/updates/0006_verify_pdf_inventory.sql').read_text()).splitlines()
  assert len(checks)==5 and all(c.endswith('|t') for c in checks),checks
  print('Five inventory checks passed')
  sql((root/'supabase/updates/0008_confirmation_relay.sql').read_text())
  checks=sql('begin read only;\n'+(root/'supabase/updates/0009_verify_confirmation_relay.sql').read_text()+'\nrollback;').splitlines()
  assert len(checks)==10 and all(c.endswith('|t') for c in checks),checks
  print('Ten confirmation relay checks passed')
  if os.getenv('CYRA_OFFLINE_ADMIN')=='1':
   from check_admin_api import verify_admin
   verify_admin(root,sql,service,parallel)
  else:verify()
 finally:run([pg/'pg_ctl','-D',data,'-m','fast','-w','stop'])
