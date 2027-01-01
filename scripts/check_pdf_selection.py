"""Cold-start Vite regression test. No hosted credentials, proxy or payment backend."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import time
from collections import Counter

from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.support.ui import WebDriverWait

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'apps/registration'
SERVER = """
import {createServer} from 'vite';
import {PDF} from '@libpdf/core';
import {writeFileSync} from 'node:fs';
const dir = process.env.FIXTURE;
for(let i=1;i<=4;i++){
 const doc=PDF.create();
 for(let n=0;n<i;n++)doc.addPage();
 writeFileSync(dir+'/'+i+'.pdf',await doc.save());
}
const server=await createServer({
 envDir:dir, cacheDir:dir+'/cache', clearScreen:false,
 server:{host:'127.0.0.1',port:5189,strictPort:true},
 plugins:[{name:'offline-registration',
 // Offline policy tabs must not request the external font stylesheet.
 transformIndexHtml(html){return html.replace(/<link[^>]*fonts[.](googleapis|gstatic)[.]com[^>]*>/g,'')},
 configureServer(s){
   s.middlewares.use((req,res,next)=>{
     const path=req.url.split('?')[0];
     if(!/^\\/(api|rest|auth)\\//.test(path))return next();
     if(path==='/api/auth/session'){res.statusCode=401;res.end(JSON.stringify({code:'signed_out'}));return;}
     const data={
       '/api/public/stats':{
        registration_status:'open',registration_open:true,revision:1,
        event:{event_name:'Offline CyRA',contact_phone:'+1 202 555 0123',contact_email:'support@example.invalid',discord_invite_url:'https://example.invalid/discord',award_venue:'Offline Hall',fee_per_participant_inr:200,min_team_size:1,max_team_size:4},
        schedule:{registration_opens_at:'2020-01-01',registration_closes_at:'2099-01-01',
        qualifiers_start_at:'2099-01-02',qualifiers_end_at:'2099-01-03',finals_start_at:'2099-01-05T10:00Z',
        finals_end_at:'2099-01-05T11:00Z',award_ceremony_start_at:'2099-01-05T12:00Z',award_ceremony_end_at:'2099-01-05T13:00Z'},
        total_teams:2,total_participants:4,max_participants:2000,show_counts:true,capacity_reached:false,final_team_grace_active:false},
       '/api/public/check-availability':{team_name_taken:false,taken_usernames:[],taken_emails:[]}
     }[path];
     if(!data)res.statusCode=403;
     res.setHeader('Content-Type','application/json');
     res.end(JSON.stringify(data||{}));
   });
 }}]
});
await server.listen();
console.log('Fixture ready');
"""
TRACE = """
window.steps=[];
for(const event of ['submit','beforeunload','unhandledrejection'])
 addEventListener(event,()=>console.info('wizard-event',event),true);
new MutationObserver(()=>{
 const q=s=>document.querySelector(s);
 const step=q('input[type=file]')?'participants':q('input[placeholder=KitsuneZero]')?'team':
   q('button[aria-pressed]')?'size':
   document.body?.innerText.includes('Review and consent')?'review':'other';
 if(step!==steps.at(-1)) {steps.push(step);console.info('wizard-step',step)}
}).observe(document,{childList:true,subtree:true});
"""


def trace(page):
    events = []
    requests = []
    for line in page.get_log('browser'):
        msg = line['message']
        if 'wizard-' in msg or line['level']=='SEVERE':
            events.append(msg[:170])
    for line in page.get_log('performance'):
        m = json.loads(line['message'])['message']
        params = m['params']
        if m['method']=='Network.webSocketFrameReceived':
            if 'full-reload' in params['response']['payloadData']:
                events.append('Vite full-reload')
        if m['method']=='Network.requestWillBeSent':
            path = params['request']['url'].split('?')[0].replace('http://127.0.0.1:5189','')
            if path.startswith(('/api/', '/rest/', '/auth/')) or path=='/register':
                requests.append(path)
    print('Browser events',events,'requests',dict(Counter(requests)),flush=True)
    return events,requests


def test(page, folder, n, mobile):
    page.execute_cdp_cmd('Emulation.setDeviceMetricsOverride',dict(width=390 if mobile else 1360,
                         height=875,deviceScaleFactor=2 if mobile else 1,mobile=mobile))
    page.execute_cdp_cmd('Emulation.setTouchEmulationEnabled',{'enabled':mobile})
    page.get('http://127.0.0.1:5189/register')
    wait = WebDriverWait(page,15,poll_frequency=.15)
    def js(expr,*args):
        return page.execute_script('return '+expr,*args)
    def find(selector):
        return wait.until(lambda _:js('document.querySelector(arguments[0])',selector))
    def click(text):
        button=wait.until(lambda _:js("""[...document.querySelectorAll('button')].find(b=>
          b.innerText.trim().includes(arguments[0]) && !b.disabled && b.offsetWidth)""",text))
        js('arguments[0].click()',button)
        time.sleep(.5)
    def choose(name):
        find('input[type=file]').send_keys(str(folder/name))
    def fields():
        return js("""Array.from(document.querySelectorAll('input:not([type=file])'),e=>e.value)""")
    def heap():
        return round(js('performance.memory.usedJSHeapSize')/1048576,1)
    def preview():
        wait.until(lambda _:js("document.querySelectorAll('button canvas').length") == n)
    print('Testing',n,'mobile' if mobile else 'desktop',flush=True)
    find('dialog[open]')
    click('Continue')
    fee=275 if n==3 else 200
    if n==3:
        page.execute_script("""
          const original=window.fetch
          window.fetch=async(url,opts)=>{
            const res=await original(url,opts)
            if (!String(url).includes('/api/public/stats')) return res
            const data=await res.json()
            data.event.fee_per_participant_inr=275
            return Response.json(data)
          }
          document.dispatchEvent(new Event('visibilitychange'))
        """)
        wait.until(lambda _:js("document.body.innerText.includes('₹275 per participant')"))
    find('input[placeholder=KitsuneZero]').send_keys('OfflineTeam')
    find('input[placeholder^=Enter]').send_keys('Example College')
    click('Continue')
    click(str(n)+' member')
    click('Continue')
    find('input[type=file]')
    for i in range(n):
        if i and mobile:click('Participant '+str(i+1))
        for prefix,value in [('Name',f'Example Person{i}'),('sakura',f'example{i}'),
                             ('987','9876543210'),('name@',f'person{i}@example.invalid')]:
            page.find_elements('css selector',f'input[placeholder^="{prefix}"]')[i].send_keys(value)
    time.sleep(.85)
    saved=fields()
    assert len(saved)>=5*n and 'Example Person0' in saved
    origin=js('performance.timeOrigin')
    before=heap()
    trace(page)
    js('window.firstParticipant=document.querySelector("input[placeholder^=Name]")')
    assert js("""document.querySelectorAll('section[aria-label="Team College ID Proof"] button:not([type="button"])').length""") == 0
    choose(f'{n}.pdf')
    wait.until(lambda _:js("""performance.timeOrigin!==arguments[0] ||
        document.querySelector('button canvas,section[aria-label="Team College ID Proof"] [role=alert]')""",origin))
    time.sleep(1.5)
    print('Navigation',js("performance.getEntriesByType('navigation')[0].type"),
          'same document',origin==js('performance.timeOrigin'),'step',js('steps'),
          'heap MiB',before,heap(),flush=True)
    events,requests=trace(page)
    assert origin==js('performance.timeOrigin'), 'PDF selection reloaded the document'
    assert js("firstParticipant.isConnected") and fields()==saved
    assert not events and all(p in ['/api/public/stats','/api/public/check-availability'] for p in requests)
    preview()
    print('Canvas backing MiB',round(js("Array.from(document.querySelectorAll('button canvas')).reduce((v,c)=>v+c.width*c.height*4,0)")/1048576,1))
    if n<=2:
        for name,message in [('4.pdf','exactly'),('large.pdf','smaller than 3 MB'),('bad.pdf','damaged')]:
            choose(name)
            wait.until(lambda _:js("""document.querySelector('section[aria-label="Team College ID Proof"] [role=alert]')?.innerText.includes(arguments[0])""",message))
            assert fields()==saved
        choose(f'{n}.pdf')
        preview()
    (folder/'replacement.pdf').write_bytes((folder/f'{n}.pdf').read_bytes())
    choose('replacement.pdf')
    preview()
    assert fields()==saved and js("document.body.innerText.includes('replacement.pdf')")
    click('Remove')
    assert fields()==saved and not js("document.querySelector('button canvas')")
    choose(f'{n}.pdf')
    preview()
    click('Back')
    click('Continue')
    preview()
    assert fields()==saved
    click('Continue')
    wait.until(lambda _:js("document.body.innerText.includes('Review and consent')"))
    assert js("document.body.innerText.includes('OfflineTeam') && document.body.innerText.includes(arguments[0])",f'{n}.pdf')
    if n in (1,2):
        box=find('main input[type=checkbox]')
        assert js('arguments[0].required && !arguments[0].checkValidity()',box)
        assert js("Array.from(document.querySelectorAll('main button')).some(b=>b.disabled && b.innerText.includes('Proceed to Payment'))")
        assert js("document.querySelector('main label').textContent.trim()")=='I confirm that the registration details and uploaded ID proofs are accurate and agree to the Terms and Conditions, Privacy Policy and Refund Policy.'
        assert js("document.body.innerText.includes('Registration fees are non-refundable except under the circumstances specified in our Refund Policy.')")
        js('arguments[0].click()',box)
        assert box.is_selected()
        original=page.current_window_handle
        policies=page.find_elements('css selector','main label a,main p a[href="/refund-policy"]')
        assert [a.get_dom_attribute('href') for a in policies]==['/terms','/privacy','/refund-policy','/refund-policy']
        for a in policies:
            assert a.get_attribute('target')=='_blank' and 'noopener' in a.get_attribute('rel')
            href=a.get_attribute('href')
            js('arguments[0].click()',a)
            wait.until(lambda _:len(page.window_handles)==2)
            page.switch_to.window(next(w for w in page.window_handles if w!=original))
            find('main h1')
            assert page.current_url==href and js('window.opener===null')
            page.close()
            page.switch_to.window(original)
            assert box.is_selected() and js('performance.timeOrigin')==origin
            assert js("document.body.innerText.includes('OfflineTeam') && document.body.innerText.includes(arguments[0])",f'{n}.pdf')
        assert js("""['/terms','/privacy','/refund-policy'].every(path=>
          document.querySelector('footer a[href="'+path+'"]').target==='_blank')""")
        print('PASS consent and review policy tabs',flush=True)
    if n>2:
        js('arguments[0].click()',find('main input[type=checkbox]'))
    click('Proceed to Payment')
    wait.until(lambda _:js('location.pathname')=='/checkout')
    assert page.current_url=='http://127.0.0.1:5189/checkout'
    assert js("performance.timeOrigin")==origin
    body=lambda:js('document.querySelector("main").innerText')
    wait.until(lambda _:'Order Summary' in body())
    assert all(k in body() for k in ['Offline CyRA','OfflineTeam','External','Example College',
        'person0@example.invalid','Team PDF validated','Payment Summary',
        f'₹{fee} × {n}',f'Pay Now ₹{fee*n:,}']+[f'Example Person{i}' for i in range(n)]),body()
    assert not js("document.querySelector('main canvas,main object,main iframe,main input[type=file]')")
    assert js('document.documentElement.scrollWidth<=innerWidth+1')
    assert js("""['/terms','/privacy','/refund-policy'].every(path=>
        document.querySelector('main a[href="'+path+'"]').target==='_blank' &&
        document.querySelector('footer a[href="'+path+'"]').target==='_blank')""")
    before=js("document.documentElement.classList.contains('dark')")
    js("""document.querySelector('button[aria-label^="Switch to"]').click()""")
    wait.until(lambda _:js("document.documentElement.classList.contains('dark')")!=before)
    click('Pay Now')
    assert 'Payment gateway integration is currently pending. Online payments will be available soon.' in body()
    assert not js("sessionStorage.getItem('cyra-fresh-resume')")
    if n==1:
        for policy in ['/terms','/privacy','/refund-policy']:
            js("""document.querySelector('main a[href="'+arguments[0]+'"]').click()""",policy)
            wait.until(lambda _:len(page.window_handles)==2)
            page.switch_to.window(next(w for w in page.window_handles if w!=original))
            find('main h1')
            assert js('location.pathname')==policy and js("window.opener===null")
            page.close()
            page.switch_to.window(original)
            assert 'OfflineTeam' in body() and js('performance.timeOrigin')==origin
    click('Cancel Registration')
    find('dialog[open]')
    click('Keep editing')
    assert not js('document.querySelector("dialog[open]")')
    page.back()
    wait.until(lambda _: 'Review and consent' in body())
    assert find('main input[type=checkbox]').is_selected()
    assert f'{n}.pdf' in body()
    click('Proceed to Payment')
    click('Edit Registration')
    assert js('location.pathname')=='/register'
    print('PASS checkout summary, no payment, history and edit',n,flush=True)
    preview()
    assert fields()==saved and origin==js('performance.timeOrigin')
    events,requests=trace(page)
    assert all('wizard-step' in e for e in events)
    assert not any('/pdf/' in p or '/auth/' in p or p=='/register' for p in requests)
    print('PASS',n,flush=True)


    if n==4:
        click('Continue')
        js('arguments[0].click()',find('main input[type=checkbox]'))
        click('Proceed to Payment')
        click('Cancel Registration')
        click('Confirm cancellation')
        wait.until(lambda _:js('location.pathname')=='/')
        page.back()
        wait.until(lambda _:js('location.pathname')=='/register')
        assert 'OfflineTeam' not in body()
        print('PASS confirmed draft cancellation',flush=True)

    if n == 1:
        # Exercise an unavailable uniqueness check separately from file selection.
        js("""(()=>{const send=window.fetch;window.fetch=(url,init)=>
            String(url).endsWith('/check-availability') ?
              Promise.resolve(Response.json({error:'Fixture unavailable'},{status:503})) :
              send(url,init)})()""")
        click('Continue')
        wait.until(lambda _:js("document.body.innerText.includes('Unable to verify availability')"))
        assert fields()==saved and origin==js('performance.timeOrigin')
        preview()
        print('PASS availability error retained roster and PDF', flush=True)


def policy_navigation(page):
    wait=WebDriverWait(page,20)
    js=page.execute_script
    for width in (375,1366):
        page.execute_cdp_cmd('Emulation.setDeviceMetricsOverride',dict(width=width,height=875,deviceScaleFactor=1,mobile=width==375))
        page.get('http://127.0.0.1:5189/checkout')
        wait.until(lambda _:'Checkout unavailable' in js('return document.body.innerText'))
        assert not js("return document.body.innerText.includes('Pay Now')")
        js("""document.querySelector('main a[href="/register"]').click()""")
        wait.until(lambda _:page.current_url.endswith('/register'))
        page.get('http://127.0.0.1:5189/privacy')
        for path in ['/terms','/privacy','/refund-policy']:
            selector='footer a[href="'+path+'"]'
            anchor=wait.until(lambda _:js('return document.querySelector(arguments[0])',selector))
            assert anchor.is_displayed()
            js('arguments[0].click()',anchor)
            wait.until(lambda _:page.current_url.endswith(path))
        page.refresh()
        wait.until(lambda _:js("""return document.querySelector('main a[href="tel:+12025550123"]')"""))
        assert js("""return document.querySelector('main h1').innerText==='Refund Policy'
          && document.querySelectorAll('main article section').length===6
          && !!document.querySelector('main a[href="mailto:support@example.invalid"]')
          && !!document.querySelector('main a[href="https://example.invalid/discord"][target="_blank"]')
          && document.body.innerText.includes('within 7 days')
          && document.body.innerText.includes('within 7–10 working days')""")
        for mode in ('light','dark'):
            if js("return document.documentElement.classList.contains('dark')")!=(mode=='dark'):
                js("""document.querySelector('button[aria-label="Switch to '+arguments[0]+' mode"]').click()""",mode)
            wait.until(lambda _:js("return document.documentElement.classList.contains('dark')")==(mode=='dark'))
            assert js("return document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('main section')].every(s=>s.scrollWidth<=s.clientWidth+1)")
        print('PASS footer, direct route, contacts, both themes',width,flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mobile-first',action='store_true',help='Reverse viewport assignments')
    args=parser.parse_args()
    with TemporaryDirectory(dir=WEB/'node_modules') as temp:
        folder=Path(temp)
        (folder/'bad.pdf').write_bytes(b'%PDF-1.7\ntruncated')
        (folder/'large.pdf').write_bytes(b'x'*3000001)
        env=dict(PATH=os.environ['PATH'],FIXTURE=temp,VITE_CYRA_SCHEMA_MODE='fresh')
        server=subprocess.Popen(['node','--input-type=module','-e',SERVER],cwd=WEB,env=env,
                                stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
        try:
            for line in server.stdout:
                if 'Fixture ready' in line:break
                print(line.strip())
            else:raise RuntimeError('Fixture startup failed')
            options=webdriver.ChromeOptions()
            options.binary_location='/usr/bin/chromium'
            for arg in ['--headless','--disable-background-networking','--disable-sync','--no-first-run',
                        '--enable-precise-memory-info','--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE 127.0.0.1',
                        '--user-data-dir='+str(folder/'profile')]:
                options.add_argument(arg)
            options.set_capability('goog:loggingPrefs',{'browser':'ALL','performance':'ALL'})
            with webdriver.Chrome(service=Service('/usr/bin/chromedriver'),options=options) as page:
                page.execute_cdp_cmd('Network.enable',{})
                page.execute_cdp_cmd('Network.setBlockedURLs',{'urls':['https://*']})
                page.execute_cdp_cmd('Page.addScriptToEvaluateOnNewDocument',{'source':TRACE})
                policy_navigation(page)
                for n in [1,2,3,4]:
                    try:test(page,folder,n,(n%2==0) != args.mobile_first)
                    except Exception:
                        trace(page)
                        print(page.find_element('tag name','body').text[:1200])
                        raise
        finally:
            server.terminate()
            print(server.communicate(timeout=10)[0][-1400:])


if __name__=='__main__':
    main()
