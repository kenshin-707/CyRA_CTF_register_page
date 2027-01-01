"""Via CYRA_OFFLINE_ADMIN=1 python3 -B scripts/test_fresh.py only.
Compiled SPA and real Express on loopback. Auth and PostgREST fixture with real session SQL.
"""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from http.client import HTTPConnection
import base64,json,os,threading,subprocess,time,tempfile,secrets,socket
from pathlib import Path
from urllib.parse import urlsplit
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.support.ui import WebDriverWait

def verify_admin(root,sql,service,parallel):
    for name in ('0001_event_schedule','0002_admin_sessions','0003_admin_cutover'):
        sql((root/'supabase/updates'/f'{name}.sql').read_text())
    checks=sql((root/'supabase/updates/0004_verify_admin_sessions.sql').read_text()).splitlines()
    assert len(checks)==7 and all(row.endswith('|t') for row in checks),checks
    print('PASS seven read-only checks',flush=True)
    for role in ['anon','authenticated']:
        sql("select public.cyra_admin_session('read','x')",'permission denied',role)
        sql('select * from public.event_config','permission denied',role)
        sql("select public.cyra_set_active(gen_random_uuid(),true)",'permission denied',role)
    for role in ['anon','authenticated','service_role']:
        sql('select * from cyra_private.admin_sessions','permission denied',role)
    names=['admin','review','inactive','staff']
    people={name+'@example.invalid':dict(id='00000000-0000-4000-8000-'+str(i+1).zfill(12),email=name+'@example.invalid') for i,name in enumerate(names)}
    for name,role in [('review','reviewer'),('inactive','admin'),('staff','admin')]:
        user=people[name+'@example.invalid']
        sql(f"""insert into auth.users values('{user["id"]}','{user["email"]}',now());
        insert into admin_users(id,email,full_name,role,is_active) values('{user["id"]}','{user["email"]}','{name}','{role}',{str(name!='inactive').lower()});""")
    print('PASS additive migration, cutover, role restrictions',flush=True)
    provider_tokens={}
    state=dict(refresh=0,password=0,network=False,outage=False)
    password=secrets.token_hex(16)
    dist=root/'apps/registration/dist'
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self,*a,**kw):super().__init__(*a,directory=str(dist),**kw)
        def log_message(self,*a):pass
        def reply(self,data,code=200):
            self.send_response(code)
            self.send_header('Content-Type','application/json')
            self.end_headers()
            self.wfile.write(json.dumps(data).encode())
        def do_GET(self):
            route=urlsplit(self.path).path
            body=self.rfile.read(int(self.headers.get('Content-Length',0)))
            if self.server is web:
                if not route.startswith('/api/'):
                    if route.startswith('/k3nsh1n'):self.path='/index.html'
                    return super().do_GET()
                conn=HTTPConnection('127.0.0.1',ports[0],timeout=25)
                conn.request(self.command,self.path,body,dict(self.headers))
                result=conn.getresponse()
                self.send_response(result.status)
                for h,v in result.getheaders():
                    if h.lower() in ('content-type','set-cookie','cache-control'):self.send_header(h,v)
                self.end_headers()
                self.wfile.write(result.read());conn.close()
                return
            args=json.loads(body) if body else {}
            if route.startswith('/auth/v1/'):
                if state['network']:return
                if state['outage']:return self.reply({},503)
                token=self.headers.get('authorization','').split(' ')[-1]
                if route.endswith('/logout'):return self.reply({})
                if route.endswith('/user'):return self.reply(provider_tokens.get(token,{}))
                if 'refresh_token' in args:
                    state['refresh']+=1
                    time.sleep(.25)
                    user=provider_tokens.pop(args['refresh_token'],None)
                else:
                    state['password']+=1
                    user=people.get(args.get('email')) if args.get('password')==password else None
                if not user:return self.reply({'error_code':'invalid_credentials'},400)
                access,refresh=secrets.token_hex(21),secrets.token_hex(22)
                provider_tokens[access]=provider_tokens[refresh]=user
                return self.reply(dict(user=user,access_token=access,refresh_token=refresh,expires_in=3600))
            if route.endswith('/rpc/cyra_admin_session'):
                blob=base64.b64encode(body).decode()
                output=service(f"""with x as (select convert_from(decode('{blob}','base64'),'utf8')::jsonb b)
                 select public.cyra_admin_session(b->>'op',b->>'k',b->'args') from x""")
                return self.reply(json.loads(output or 'null'))
            if route.endswith('/event_config'):
                row=json.loads(service('select row_to_json(e) from event_config e'))
                return self.reply(row if 'object' in self.headers.get('Accept','') else [row])
            if route.endswith('/rpc/pdf_unused_count'):
                assert len(args['p_target'])==64 and args['p_target'].isalnum()
                return self.reply(int(service("select pdf_unused_count('"+args['p_target']+"')")))
            if route.endswith('/rpc/get_admin_dashboard_summary'):
                return self.reply(json.loads(service('select get_admin_dashboard_summary()')))
            if route.endswith('/rpc/get_email_queue_summary'):
                return self.reply(json.loads(service('select get_email_queue_summary(95)')))
            if route.endswith('/admin_users'):return self.reply(json.loads(service('select json_agg(a) from admin_users a')))
            return self.reply([])
        do_POST=do_PATCH=do_GET
    host='127.0.0.1'
    web=ThreadingHTTPServer((host,0),Handler)
    upstream=ThreadingHTTPServer((host,0),Handler)
    origin=f'http://{host}:{web.server_port}'
    backend=root/'services/credential-service'
    ports=[];procs=[]
    def call(path,body=None,session=None,expected=200,port=0,overrides=None):
        conn=HTTPConnection(host,ports[port],timeout=24)
        headers={'Origin':origin,'Content-Type':'application/json','X-Cyra-Admin':'1'}
        if session:headers.update({'Cookie':session[0],'X-CSRF-Token':session[1]})
        headers.update(overrides or {})
        conn.request('GET' if body is None else 'PATCH' if path.endswith('/active') else 'POST','/api/'+path,json.dumps(body) if body is not None else None,headers)
        res=conn.getresponse();data=res.read();conn.close()
        assert res.status==expected,(path,res.status,expected)
        assert 'no-store' in res.getheader('Cache-Control','')
        assert all(k.encode() not in data for k in [password,'access_token','refresh_token','envelope',*provider_tokens])
        if path=='auth/login' and expected==200:
            cookie=res.getheader('Set-Cookie')
            assert 'HttpOnly' in cookie and 'SameSite=Lax' in cookie and 'Domain=' not in cookie
            return (cookie.split(';')[0],json.loads(data)['csrf'])
        if res.status!=204 and 'json' in res.getheader('content-type',''):return json.loads(data)
    def login(who='admin',expected=200,prior=None):
        return call('auth/login',dict(email=who+'@example.invalid',password=password),prior,expected)
    try:
        for server in (upstream,web):
            threading.Thread(target=server.serve_forever,daemon=True).start()
        for i in range(2):
            with socket.socket() as sock:sock.bind((host,0));ports.append(sock.getsockname()[1])
            env=dict(PATH=os.environ['PATH'],DOTENV_CONFIG_PATH='/dev/null',NODE_OPTIONS='--require='+str(root/'scripts/fresh_offline.cjs'),
              CYRA_SCHEMA_MODE='fresh',NODE_ENV='development',PORT=str(ports[i]),CORS_ORIGIN=origin,APP_ORIGIN=origin,
              SUPABASE_URL=f'http://{host}:{upstream.server_port}',SUPABASE_SERVICE_ROLE_KEY='service'*6,SUPABASE_ANON_KEY='anon'*10,
              CREDENTIAL_ENCRYPTION_KEY='a'*64,PDF_STORAGE_UPLOAD_HMAC_SECRET='b'*64,PDF_STORAGE_ADMIN_HMAC_SECRET='c'*64,
              PDF_STORAGE_BRIDGE_URL='https://script.google.com/macros/s/offline_only/exec',PDF_DRIVE_ROOT_FOLDER_ID='offline_only',
              ADMIN_SESSION_ENCRYPTION_KEY='d'*64)
            procs.append(subprocess.Popen(['node','dist/index.js'],cwd=backend,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL))
            for _ in range(100):
                try:call('auth/session',expected=401,port=i);break
                except ConnectionError:time.sleep(.1)
            else:raise RuntimeError('Local API startup failed')
        call('admin/dashboard-summary',expected=401,overrides={'Authorization':'Bearer offline'})
        call('auth/login',dict(email='admin@example.invalid',password='incorrect'),expected=401)
        assert state['password']==1
        login('inactive',403)
        old=login()
        current=login(prior=old)
        assert old!=current
        call('auth/session',session=old,expected=401)
        call('auth/session',session=current,port=1)
        call('auth/refresh',{},current,403,overrides={'X-CSRF-Token':'incorrect'})
        call('auth/refresh',{},current,403,overrides={'Origin':'https://other.invalid'})
        call('auth/verify-password',{'password':password},current)
        call('credentials/reveal',{'adminPassword':'incorrect'},current,403)
        state['outage']=True
        assert call('auth/session',session=current,expected=503)['code']=='unavailable'
        state['outage']=False;state['network']=True
        assert call('auth/session',session=current,expected=502)['code']=='network'
        state['network']=False
        sql("update cyra_private.admin_sessions set access_until=now()")
        parallel(lambda i:call('auth/refresh',{},current,port=i%2),range(5))
        assert state['refresh']==1
        print('PASS two instances, concurrent refresh, rotation, CSRF, inactive, wrong password and provider failures',flush=True)
        review=login('review')
        call('admin/dashboard-summary',session=review)
        assert call('emails/queue-stats',session=review)['relay_health']=='disabled'
        call('emails/switch',{'enabled':True},review,403)
        call('emails/run',{},review,403)
        call('emails/tick',{},review,403)
        call('emails/switch',{'enabled':True},current,409)
        call('emails/run',{},current,403,overrides={'X-CSRF-Token':'incorrect'})
        call('admin/users',session=review,expected=403)
        call('credentials/export-audit',session=review,expected=403)
        call('pdf/admin',{'action':'list'},review,403)
        call('pdf/admin',{'action':'inventory'},review,403)
        assert call('pdf/admin',{'action':'inventory'},current)==dict(remaining=0,low=True,optimized=False)
        staff=login('staff')
        assert call('pdf/admin',{'action':'inventory'},staff)['low']
        call('credentials/export-audit',session=staff)
        call('admin/users',session=staff,expected=403)
        uid=people['review@example.invalid']['id']
        for active in (False,True):call('admin/users/'+uid+'/active',{'active':active},current)
        call('auth/session',session=review,expected=401)
        call('admin/users/'+people['admin@example.invalid']['id']+'/active',{'active':False},current,403)
        call('admin/teams/export',{},current)
        call('auth/logout',{},current,204)
        call('auth/session',session=current,expected=401)
        sql("update cyra_private.admin_sessions set idle_until=now()-interval '1 minute'")
        call('auth/session',session=staff,expected=401)
        for _ in range(10):service("select cyra_admin_session('limit',repeat('1',64))")
        assert service("select cyra_admin_session('limit',repeat('1',64))")=='false'
        print('PASS directory changes, RBAC, expiry, logout and non-revival',flush=True)
        with tempfile.TemporaryDirectory() as folder:
            options=webdriver.ChromeOptions()
            options.binary_location='/usr/bin/chromium'
            for arg in ['--window-size=1440,960','--headless','--disable-background-networking','--disable-sync','--no-first-run',
               '--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE 127.0.0.1','--user-data-dir='+folder]:
                options.add_argument(arg)
            options.set_capability('goog:loggingPrefs',{'performance':'ALL'})
            with webdriver.Chrome(service=Service('/usr/bin/chromedriver'),options=options) as p:
                wait=WebDriverWait(p,15)
                js=p.execute_script
                def text():return js('return document.body.innerText').lower()
                def open_page(path):
                    p.execute_cdp_cmd('Network.enable',{})
                    p.execute_cdp_cmd('Network.setBlockedURLs',{'urls':['https://*']})
                    p.get(origin+'/k3nsh1n'+path)
                open_page('')
                wait.until(lambda _:p.find_elements('css selector','input[type=email]'))
                p.find_element('css selector','input[type=email]').send_keys('admin@example.invalid')
                p.find_element('css selector','input[type=password]').send_keys(password)
                p.find_element('css selector','button[type=submit]').click()
                wait.until(lambda _:'dashboard overview' in text())
                assert not js("return document.cookie.includes('cyra_admin')||Object.keys(localStorage).some(k=>k.includes('auth-token'))")
                first=p.current_window_handle
                p.switch_to.new_window('tab')
                open_page('/dashboard')
                wait.until(lambda _:'dashboard overview' in text())
                links=js("return [...new Set([...document.querySelectorAll('a[href^=\"/k3nsh1n/\"]')].map(a=>a.pathname))]")
                assert len(links)>=12,len(links)
                for path in links:
                    js("document.querySelector('a[href=\"'+arguments[0]+'\"]').click()",path)
                    wait.until(lambda _:js('return location.pathname')==path)
                    time.sleep(.4)
                    if path.endswith('/emails'):
                        wait.until(lambda _:all(word in text() for word in ('remaining quota','uncertain','deferred','disabled')))
                        assert js("return [...document.querySelectorAll('button')].some(b=>b.innerText.toLowerCase().includes('enable outgoing')&&b.disabled)")
                    if path.endswith(('/payments','/documents')):
                        js("Array.from(document.querySelectorAll('button')).find(b=>b.innerText.includes('Load or refresh')).click()")
                        time.sleep(.3)
                        js("Array.from(document.querySelectorAll('button')).find(b=>b.innerText.includes('Check unused Drive IDs')).click()")
                        wait.until(lambda _:'0 unused drive ids' in text() and 'low inventory' in text())
                    assert js("return !!document.querySelector('main') && document.querySelector('main').innerText.length>0") and 'authenticate session' not in text(),path
                js("Array.from(document.querySelectorAll('button')).find(b=>b.innerText.toLowerCase().includes('sign out')).click()")
                wait.until(lambda _:'authenticate session' in text())
                p.switch_to.window(first)
                wait.until(lambda _:'authenticate session' in text())
                endpoints=set()
                for line in p.get_log('performance'):
                    msg=json.loads(line['message'])['message']
                    if msg['method']=='Network.requestWillBeSent':
                        dest=msg['params']['request']['url']
                        assert not any(x in dest for x in ('supabase.co','/rest/v1/','/auth/v1/',str(upstream.server_port)+'/'))
                    if msg['method']=='Network.responseReceived':
                        response=msg['params']['response'];path=urlsplit(response['url']).path
                        if path.startswith('/api/'):
                            endpoints.add(path)
                            assert response['status']<400 or (path=='/api/auth/session' and response['status']==401),(path,response['status'])
                assert {'/api/admin/dashboard-summary','/api/admin/teams','/api/admin/event-config','/api/admin/timeline','/api/admin/users','/api/admin/audit-logs','/api/pdf/admin','/api/credentials/export-audit','/api/credentials/statuses','/api/emails/queue-stats'}<=endpoints,endpoints
                print('PASS compiled admin SPA modules',len(links),'two tabs, session restoration, logout, no direct provider requests',flush=True)
    finally:
        for proc in procs:proc.terminate();proc.wait(timeout=10)
        for server in (web,upstream):server.shutdown();server.server_close()
