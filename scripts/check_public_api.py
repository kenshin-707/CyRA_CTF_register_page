"""Actual fresh routes on a disposable Vite server. Block external requests and stub all data."""
from check_pdf_selection import ROOT, WEB, SERVER
from pathlib import Path
from tempfile import TemporaryDirectory
import os, time, subprocess
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.common.keys import Keys


import json
url='http://127.0.0.1:5194'
server_js=SERVER.replace('5189','5194')
script="""
const send=window.fetch;
window.reads=0;
window.broken=location.search.includes('broken');
window.fetch=async (input, options)=>{
 const path=String(input);
 if(!path.includes('/api/public/stats'))return send(input,options);
 window.reads++;
 if(window.broken)throw new TypeError('Offline');
 const data=await (await send(input,options)).json();
 if(location.search.includes('open'))return Response.json(data);
 return Response.json({...data,registration_open:false,registration_status:'manual_closed'});
};
"""
def test(p):
    wait=WebDriverWait(p,18,poll_frequency=.1)
    js=p.execute_script
    def body():return js('return document.body.innerText').lower()
    def audit():
        for entry in p.get_log('performance'):
            data=json.loads(entry['message'])['message']
            if data['method']!='Network.requestWillBeSent':continue
            path=data['params']['request']['url']
            assert not any(t in path for t in ['/rest/v1','/auth/v1','/realtime/v1','supabase.co','127.0.0.1:5195','/storage/v1','/functions/v1','/lib/supabase.ts','supabase_supabase-js']), 'Unexpected SDK request'
            if '/api/' in path and '/src/' not in path:assert path.startswith(url+'/api/public/'), 'Unexpected API origin'
    for width in (375,1366):
        p.execute_cdp_cmd('Emulation.setDeviceMetricsOverride',dict(width=width,height=800,deviceScaleFactor=1,mobile=width==375))
        for route in ['/','/register','/rules','/terms','/privacy','/contact']:
            p.get(url+route)
            wait.until(lambda _:js('return window.reads===1') and 'jan 2099' in body())
            if route=='/register':assert 'registration closed.' in body()
            if route=='/':assert 'offline hall' in body() and 'status: closed' in body()
            assert js('return document.documentElement.scrollWidth<=innerWidth+2'),(route,width)
            assert js('return window.reads')==1
            audit()
        p.get(url+'/register?broken')
        wait.until(lambda _:'retry connection' in body())
        assert js('return window.reads')==2 and 'registration closed.' not in body()
        assert not js('return document.querySelector("dialog[open],#start-registration")')
        js("window.broken=false;document.querySelector('[role=alert] button').click()")
        wait.until(lambda _:'registration closed.' in body())
        assert js('return window.reads')==3
        p.get(url+'/register?open')
        wait.until(lambda _:js('return !!document.querySelector("dialog[open]")'))
        js("window.broken=true;new BroadcastChannel('cyra-schedule').postMessage('refresh')")
        wait.until(lambda _:'retry connection' in body())
        assert not js('return document.querySelector("dialog[open],#start-registration")')
        js("window.broken=false;document.querySelector('[role=alert] button').click()")
        wait.until(lambda _:js('return !!document.querySelector("dialog[open]")'))
        audit()
        print('PASS',width,'six routes, one read each, no SDK requests, closure, outage and recovery',flush=True)
with TemporaryDirectory(dir=WEB/'node_modules') as temp:
    env=dict(PATH=os.environ['PATH'],FIXTURE=temp,VITE_CYRA_SCHEMA_MODE='fresh')
    server=subprocess.Popen(['node','--input-type=module','-e',server_js],cwd=WEB,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    try:
        for line in server.stdout:
            if 'Fixture ready' in line:break
        else:raise RuntimeError('Fixture startup failed')
        options=webdriver.ChromeOptions()
        options.set_capability('goog:loggingPrefs',{'performance':'ALL'})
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
