"""Actual fresh routes on a disposable Vite server. Block external requests and stub all data."""
from check_pdf_selection import ROOT, WEB, SERVER
from pathlib import Path
from tempfile import TemporaryDirectory
import os, time, subprocess
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.common.keys import Keys

url='http://127.0.0.1:5190'
# The fixture exposes reorder/removal only to this isolated browser, without
# adding any test controls or globals to the shipped wizard.
server_js=SERVER.replace('5189','5190').replace("configureServer(s){","""enforce:'pre',
 transform(code,id){
   if(id.endsWith('/RegistrationWizard.tsx')) return code.replace('const goNext =',`
     window.swapRows=()=>setParticipants(([a,b,c,...others])=>[a,c,b,...others]);
     window.removeLast=()=>setParticipants(prev=>prev.slice(0,-1));
     const goNext =`);
 },
 configureServer(s){""")
script="""
const original=window.fetch;
window.calls=[];
window.fetch=async (url,opts={})=>{
 const path=String(url);
 if(path.includes('/api/public/stats') && location.search.includes('closed'))
   return Response.json({...await (await original(url,opts)).json(),registration_status:'manual_closed',registration_open:false});
 if(path.endsWith('/check-availability')){
   const body=JSON.parse(opts.body);
   window.calls.push(body);
   const name=body.usernames?.[0];
   if(name==='offline') throw new TypeError('offline');
   if(name==='slow') await new Promise(r=>setTimeout(r,1150));
   return Response.json({taken_usernames:name==='slow'?['slow']:[],taken_emails:[],team_name_taken:false});
 }
 return original(url,opts);
};
"""
def test(p):
    wait=WebDriverWait(p,20,poll_frequency=.1)
    def js(expr,*args):return p.execute_script('return '+expr,*args)
    def find(sel):return wait.until(lambda _:js('document.querySelector(arguments[0])',sel))
    def click(t):
        btn=wait.until(lambda _:js("""[...document.querySelectorAll('button')].find(b=>b.offsetWidth&&!b.disabled&&b.innerText.includes(arguments[0]))""",t))
        js('arguments[0].click()',btn)
        time.sleep(.45)
    def body():return js('document.body.innerText')
    for mobile in [True,False]:
        p.execute_cdp_cmd('Emulation.setDeviceMetricsOverride',dict(width=375 if mobile else 1366,height=750,deviceScaleFactor=1,mobile=mobile))
        p.get(url+'/register')
        dialog=find('dialog[open]')
        assert js("document.querySelectorAll('dialog').length===1 && !document.querySelector('dialog input')")
        assert '3,000,000' in body() and '1–4' in body()
        assert js('arguments[0].scrollWidth<=arguments[0].clientWidth',dialog)
        assert find('dialog a').get_attribute('target')=='_blank'
        js("document.querySelector('dialog button:last-child').focus()")
        p.switch_to.active_element.send_keys(Keys.TAB)
        assert js("document.activeElement===document.querySelector('dialog a')")
        p.switch_to.active_element.send_keys(Keys.SHIFT, Keys.TAB)
        assert js("document.activeElement===document.querySelector('dialog button:last-child')")
        p.switch_to.active_element.send_keys(Keys.ESCAPE)
        wait.until(lambda _:js("document.activeElement.id==='start-registration'"))
        before=js("document.documentElement.classList.contains('dark')")
        find('button[aria-label^=Switch]').click()
        click('Start registration')
        find('dialog[open]')
        assert before!=js("document.documentElement.classList.contains('dark')")
        click('Cancel')
        assert not js("document.querySelector('dialog')")
        p.get(url+'/contact')
        wait.until(lambda _:'Contact' in body())
        time.sleep(.7)
        link=find('main a[href="/register"]')
        js('arguments[0].click()',link)
        find('dialog[open]')
        click('Cancel')
        assert js('document.activeElement===arguments[0]',link)
        js('arguments[0].click()',link)
        click('Continue')
        find('input[placeholder=KitsuneZero]').send_keys('Test team')
        assert js("""Array.from(document.querySelectorAll('footer a[href="/terms"],footer a[href="/privacy"]')).every(a=>a.target==="_blank")""")
        js("document.querySelector('footer a[href=\"/register\"]').click()")
        assert not js("document.querySelector('dialog')") and find('input[placeholder=KitsuneZero]').get_attribute('value')=='Test team'
        print('PASS direct, themes, focus, cancel, link, active wizard',mobile,flush=True)
    find('input[placeholder^=Enter]').send_keys('Test College')
    click('Continue');click('4 members');click('Continue')
    selector='input[placeholder^=sakura]'
    find(selector)
    def inputs():return p.find_elements('css selector',selector)
    def change(i,value):
        e=inputs()[i]
        e.send_keys(Keys.CONTROL,'a',Keys.NULL,value)
    def status(i):
        return js("document.getElementById(arguments[0].getAttribute('aria-describedby')).innerText",inputs()[i])
    for i in range(4):change(i,'tester'+str(i))
    wait.until(lambda _: all('available.' in status(i) for i in range(4)))
    js('window.calls=[]')
    change(2,'BurstThree')
    assert 'available.' not in status(2)
    wait.until(lambda _:'available.' in status(2))
    assert js('calls')==[{'usernames':['burstthree']}],js('calls')
    change(2,'TESTER0')
    wait.until(lambda _:'Another' in status(0) and 'Another' in status(2))
    time.sleep(.5)
    assert len(js('calls'))==1
    change(2,'slow')
    assert 'available.' in status(0)
    wait.until(lambda _:len(js('calls'))==2)
    change(2,'fast')
    time.sleep(1.35)
    assert 'available.' in status(2)
    assert js('calls')[1:]==[{'usernames':['slow']},{'usernames':['fast']}]
    change(2,'offline')
    wait.until(lambda _:'Unable' in status(2))
    change(3,'pending')
    js('window.removeLast()')
    js('window.swapRows()')
    time.sleep(.65)
    assert len(inputs())==3 and 'Unable' in status(1) and 'available.' in status(2)
    assert js('calls')[3:]==[{'usernames':['offline']}],js('calls')
    js("window.calls=[]")
    emails=p.find_elements('css selector','input[placeholder^="name@"]')
    emails[0].send_keys('one@example.invalid')
    wait.until(lambda _:len(js('calls'))==1)
    emails[1].send_keys('two@example.invalid')
    wait.until(lambda _:len(js('calls'))>=2)
    time.sleep(.35)
    assert js('calls')==[{'emails':['one@example.invalid']},{'emails':['two@example.invalid']}],js('calls')
    print('PASS independent email availability',flush=True)
    print('PASS four-person burst, normalized duplicate, stale response, failure, removal, reorder',flush=True)
    p.get(url+'/register?closed')
    wait.until(lambda _:'Registration closed.' in body())
    assert not js("document.querySelector('dialog,input[placeholder=KitsuneZero]')")
    click('Resume a paid')
    find('input[aria-label="Recovery code"]')
    p.get(url+'/register?payment_return=1')
    find('input[aria-label="Recovery code"]')
    assert not js("document.querySelector('dialog')")
    print('PASS closed registration, recovery and return',flush=True)
    p.get(url+'/k3nsh1n')
    find('input[type=email]')
    find('input[type=password]')
    assert 'Load or refresh registrations' not in js('document.body.innerText')
    print('PASS unauthenticated admin login',flush=True)

with TemporaryDirectory(dir=WEB/'node_modules') as temp:
    env=dict(PATH=os.environ['PATH'],FIXTURE=temp,VITE_CYRA_SCHEMA_MODE='fresh')
    server=subprocess.Popen(['node','--input-type=module','-e',server_js],cwd=WEB,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        for line in server.stdout:
            if 'Fixture ready' in line:break
        else:raise RuntimeError('Fixture startup failed')
        options=webdriver.ChromeOptions()
        options.binary_location='/usr/bin/chromium'
        for arg in ['--headless','--disable-background-networking','--disable-sync','--no-first-run',
                    '--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE 127.0.0.1','--user-data-dir='+str(Path(temp)/'profile')]:
            options.add_argument(arg)
        with webdriver.Chrome(service=Service('/usr/bin/chromedriver'),options=options) as p:
            p.execute_cdp_cmd('Network.enable',{})
            p.execute_cdp_cmd('Network.setBlockedURLs',{'urls':['https://*']})
            p.execute_cdp_cmd('Page.addScriptToEvaluateOnNewDocument',{'source':script})
            test(p)
    finally:
        server.terminate()
        print(server.communicate(timeout=10)[0][-600:])
