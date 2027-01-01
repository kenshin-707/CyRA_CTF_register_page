"""Actual fresh routes on a disposable Vite server. Block external requests and stub all data."""
from check_pdf_selection import ROOT, WEB, SERVER
from pathlib import Path
from tempfile import TemporaryDirectory
import os, time, subprocess
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.common.keys import Keys


url='http://127.0.0.1:5192'
server_js=SERVER.replace('5189','5192').replace("configureServer(s){","""enforce:'pre',
 transform(code,id){
   // Seed in-memory component state only on this isolated Vite fixture.
   if(id.endsWith('/registration/PdfCheckout.tsx'))return code.replace('useState<Result>();',
     "useState<Result>(location.search==='?resume=complete'?{status:'complete',reference:'fixture',amount:200}:undefined); if(location.search==='?resume=review'){feePerParticipant=200;input={teamName:'Fixture',teamCategory:'external',collegeName:'Fixture',participants:[{full_name:'Fixture'}]}}");
   if(id.endsWith('/admin/services/adminService.ts')){
     code=code
       .replace('Promise<DashboardSummaryResponse> {',"Promise<DashboardSummaryResponse> { return {summary:{},recent_teams:[],registration_state:{registration_status:'manual_closed',status_label:'CLOSED',closure_reason:'manual_closed',schedule:JSON.parse(localStorage.row)}};");
     const marker='const res = await adminFetch(';
     for(const func of ['fetchAdminTimeline','updateAdminTimeline']){
       const i=code.indexOf(marker,code.indexOf('function '+func));
       code=code.slice(0,i)+(func.startsWith('update')?'localStorage.row=JSON.stringify(publicSchedule(schedulePatch(events)));':'')+
         'return {events: projectedEvents(JSON.parse(localStorage.row)),updated_at:null};'+code.slice(i);
     }
     return "import {schedulePatch,projectedEvents,publicSchedule} from '../../../../../services/credential-service/src/lib/schedule';"+code;
   }
 },
 configureServer(s){""")
script="""
localStorage.row ||= JSON.stringify({
 registration_opens_at:'2031-01-01T18:30Z',registration_closes_at:'2031-01-03T00:00:59Z',
 qualifiers_start_at:'2031-01-04T18:30Z',qualifiers_end_at:'2031-01-05T20:00Z',
 finals_start_at:'2031-01-07T00:00Z',finals_end_at:'2031-01-07T02:00Z',
 award_ceremony_start_at:'2031-01-07T02:00Z',award_ceremony_end_at:'2031-01-07T03:00Z'
});
const orig=window.fetch;
window.fetch=(url,opts)=>String(url).startsWith('/api/auth/')?
 Promise.resolve(Response.json({profile:{id:'fixture',full_name:'Fixture',role:'super_admin',email:'test@example.invalid'},csrf:'test'})):
 String(url).includes('/api/public/stats')?
 Promise.resolve(Response.json({registration_status:'manual_closed',registration_open:false,
 revision:1,event:{event_name:'Offline CyRA',award_venue:'Offline Hall',fee_per_participant_inr:200,min_team_size:1,max_team_size:4},
 show_counts:false,capacity_reached:false,final_team_grace_active:false,total_teams:null,total_participants:null,max_participants:2000,schedule:JSON.parse(localStorage.row)})):orig(url,opts);
"""
def test(p):
    wait=WebDriverWait(p,20)
    js=p.execute_script
    def body():
        return js('return document.body.innerText').lower()
    tabs=[]
    for route in ['/','/rules','/register','/register?resume=review','/register?resume=complete','/k3nsh1n/dashboard','/k3nsh1n/timeline']:
        if tabs:p.switch_to.new_window('tab')
        tabs.append(p.current_window_handle)
        p.execute_cdp_cmd('Emulation.setTimezoneOverride',{'timezoneId':'America/New_York'})
        p.execute_cdp_cmd('Network.setBlockedURLs',{'urls':['https://*']})
        p.execute_cdp_cmd('Page.addScriptToEvaluateOnNewDocument',{'source':script})
        p.get(url+route)
        if route!='/k3nsh1n/timeline':wait.until(lambda _:'jan 2031' in body())
        print('loaded',route,flush=True)
    wait.until(lambda _:js("return document.querySelectorAll('input[type=date]').length===6"))
    js("""
    function set(el,value){
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
    }
    document.querySelectorAll('input[type=date]').forEach(el=>set(el,el.value.replace('-01-','-02-')));
    set(document.querySelectorAll('input[type=time]')[6],'03:15');
    document.querySelector('button[type=submit]').click();
    """)
    wait.until(lambda _:js("return JSON.parse(localStorage.row).qualifiers_end_at.includes('03:15')"))
    p.switch_to.window(tabs[5])
    wait.until(lambda _:'feb 2031' in body() and 'jan 2031' not in body())
    print('PASS dashboard notification',flush=True)
    for tab in tabs[:5]:
        p.switch_to.window(tab)
        wait.until(lambda _:'feb 2031' in body() and '27h 15m' in body())
        assert 'jan 2031' not in body() and 'ist' in body()
        if tab==tabs[0]:
            assert 'registration opens · 2 feb 2031' in body()
            for selector in ['#about','#timeline','footer']:
                assert 'feb' in js('return document.querySelector(arguments[0]).innerText',selector).lower(),selector
        if tab==tabs[1]:
            js("Array.from(document.querySelectorAll('button')).find(b=>b.innerText.includes('How do Round 1')).click()")
            wait.until(lambda _:js("return document.querySelector('button[aria-expanded=true]').parentElement.innerText.includes('27h 15m')"))
        if tab==tabs[3]:assert 'review and consent' in body()
        if tab==tabs[4]:assert 'registration successful!' in body()
        if tab==tabs[2]:assert 'registration closed' in body()
        p.refresh()
        wait.until(lambda _:'27h 15m' in body())
    print('PASS timeline editor, five public tabs including FAQ, review and confirmation, IST, duration, closure and refresh')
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
