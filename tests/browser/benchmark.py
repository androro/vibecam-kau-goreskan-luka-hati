"""Optional Chromium QA: pip install playwright; python tests/browser/benchmark.py v1.html v2.html out-dir.
Uses actual Canvas rendering and a mock 30fps camera + synthetic inference, NOT real MediaPipe.
"""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
OLD, NEW, OUT = map(Path, sys.argv[1:4]); OUT.mkdir(parents=True, exist_ok=True)
MODEL = '''{close(){},recognizeForVideo(){const start=performance.now();while(performance.now()-start<25){};const hand=()=>Array.from({length:21},()=>({x:0,y:0,z:0}));return {landmarks:[hand(),hand()],gestures:[[{categoryName:'Thumb_Down',score:.95}],[{categoryName:'Thumb_Down',score:.95}]]};}}'''
MOCK = '''()=>{Object.defineProperty(window,'isSecureContext',{value:true,configurable:true});const canvas=document.createElement('canvas');canvas.width=960;canvas.height=720;const c=canvas.getContext('2d');let n=0;const draw=()=>{c.fillStyle='#25364e';c.fillRect(0,0,960,720);c.fillStyle='#557998';c.fillRect((n++*11)%960,100,100,300);};draw();Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{window.__stream=canvas.captureStream(30);window.__timer=setInterval(draw,33);return __stream;}}});}'''
def load(browser,path,viewport,stub=False):
    page=browser.new_page(viewport=viewport,device_scale_factor=1);errors=[];page.on('pageerror',lambda e:errors.append(str(e)));s=path.read_text();i=s.rfind('updateState();');s=s[:i]+s[i:].replace('updateState();','updateState();window.__test={effects,recognizer,camera'+(',diagnostics,quality' if path==NEW else '')+'};',1)
    if stub and path==NEW:s=s.replace('importScripts(`${CDN}/vision_bundle.js`);','self.Vision={FilesetResolver:{forVisionTasks:async()=>({})},GestureRecognizer:{createFromOptions:async()=>('+MODEL+')}};',1)
    page.set_content(s,wait_until='load');page.wait_for_function('!!window.__test');return page,errors

def sample(page,ms=1600):
    return page.evaluate('''async ms=>{const fx=__test.effects,original=fx.frame,ts=[],cost=[];fx.frame=function(now,...args){const t=performance.now();try{return original.call(this,now,...args)}finally{ts.push(now);cost.push(performance.now()-t)}};const start=performance.now();await new Promise(r=>setTimeout(r,ms));const elapsed=performance.now()-start;fx.frame=original;const gaps=ts.slice(1).map((t,i)=>t-ts[i]).sort((a,b)=>a-b);return {fps:+(ts.length/elapsed*1000).toFixed(2),meanJsMs:+(cost.reduce((a,b)=>a+b,0)/Math.max(1,cost.length)).toFixed(3),p95GapMs:+(gaps[Math.floor(gaps.length*.95)]||0).toFixed(2),frames:ts.length,particles:fx.count??(fx.particles.length+fx.splashes.length+fx.lights.length),canvas:[fx.canvas.width,fx.canvas.height]}}''',ms)
res={'environment':{},'preview':[],'simulated_inference':[],'checks':[]}
def save(): (OUT/'benchmark-results.json').write_text(json.dumps(res,indent=2))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);res['environment']={'browser':b.version,'viewport':[1280,960],'platform':'Linux headless Chromium; no real MediaPipe, physical webcam or GPU driver validation'}
 for path in [OLD,NEW]:
  page,err=load(b,path,{'width':1280,'height':960});v2=path==NEW
  if v2:page.locator('#adaptive').uncheck()
  for mode in ['rain','love','disco']:
   page.locator(f'[data-preview={mode}]').click();page.wait_for_timeout(450);r=sample(page);r.update(version='v2' if v2 else 'v1',mode=mode,preset='Balanced' if v2 else 'original');res['preview'].append(r);save();print('preview',r,flush=True)
   if v2:page.screenshot(path=str(OUT/f'VibeCam-v2-{mode}.png'),full_page=True)
  assert not err,err;page.close()
 for path in [OLD,NEW]:
  page,err=load(b,path,{'width':1280,'height':960},True);v2=path==NEW;page.evaluate(MOCK)
  if v2:page.locator('#adaptive').uncheck();page.locator('#diagnostics summary').click()
  else:page.evaluate('()=>{__test.recognizer.load=async()=>{__test.recognizer.instance='+MODEL+';return __test.recognizer.instance}}')
  page.locator('#start').click();page.wait_for_function("document.querySelector('#stage').dataset.mode==='rain'",timeout=7000);page.wait_for_timeout(600);r=sample(page,2000);r.update(version='v2' if v2 else 'v1',mode='rain',inference='25ms synthetic busy wait per frame')
  if v2:
   r.update(page.evaluate('''()=>({backend:__test.recognizer.backend,delegate:__test.recognizer.delegate,cameraFPS:__test.diagnostics.snapshot.cameraFPS,gestureFPS:__test.diagnostics.snapshot.gestureFPS,inferenceMs:__test.diagnostics.snapshot.inferenceMs,latencyMs:__test.diagnostics.snapshot.latencyMs})'''));assert r['backend']=='worker',r
   page.locator('#capture').click();page.wait_for_function("document.querySelector('#photo-dialog').open");assert page.evaluate("async()=>{const b=await fetch(document.querySelector('#photo-preview').src).then(r=>r.blob());return b.type==='image/png'&&b.size>1000}");page.locator('#close-photo').click();res['checks'].append('Actual Worker and simulated camera / gesture activation / PNG capture passed')
   page.locator('[data-preview=love]').click();page.wait_for_timeout(100);page.locator('[data-preview=disco]').click();page.wait_for_timeout(600);assert page.evaluate('__test.effects.mode')=='disco';assert page.evaluate('__test.effects.outgoing===null');res['checks'].append('Crossfade / rapid switching passed')
   if page.locator('#sound-status').count():
    page.wait_for_function("document.querySelector('#sound-status').dataset.state==='playing'");page.locator('#sound').click();page.wait_for_function("document.querySelector('#sound-status').dataset.state==='paused'");page.locator('#sound').click();page.wait_for_function("document.querySelector('#sound-status').dataset.state==='playing'")
   else:
    page.locator('#sound').click();assert page.locator('#sound').get_attribute('aria-pressed')=='true';page.locator('#sound').click();assert page.locator('#sound').get_attribute('aria-pressed')=='false'
   res['checks'].append('Audio toggle passed')
  res['simulated_inference'].append(r);save();print('synthetic',r,flush=True);page.locator('#stop').click();assert page.evaluate("__stream.getTracks().every(t=>t.readyState==='ended')&&document.querySelector('#video').srcObject===null");page.evaluate('clearInterval(__timer)')
  if v2:assert page.evaluate('__test.recognizer.worker===null&&__test.effects.count===0');res['checks'].append('Stop releases camera, worker, active particles')
  assert not err,err;save();page.close()
 page,err=load(b,NEW,{'width':390,'height':844});page.locator('[data-preview=love]').click();page.wait_for_timeout(500);page.locator('#diagnostics summary').click();page.wait_for_timeout(900);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(OUT/'VibeCam-v2-mobile.png'),full_page=True);res['checks'].append('390px mobile no horizontal overflow');assert not err,err;page.close();b.close();save()
print(json.dumps(res,indent=2),flush=True)
