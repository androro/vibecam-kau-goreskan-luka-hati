"""Chromium regression: actual MP3 decode/playback, simulated camera/inference.
Run after npm run build: python tests/browser/soundtrack.py VibeCam.html
"""
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
html=Path(sys.argv[1]).read_text().replace('updateSoundUI(sound.state);','updateSoundUI(sound.state);window.__test={sound,camera,effects,recognizer};',1)
html=html.replace('importScripts(`${CDN}/vision_bundle.js`);', '''self.Vision={FilesetResolver:{forVisionTasks:async()=>({})},GestureRecognizer:{createFromOptions:async()=>({close(){},recognizeForVideo(){const hand=()=>Array.from({length:21},()=>({x:0,y:0,z:0}));return {landmarks:[hand(),hand()],gestures:[[{categoryName:'Thumb_Down',score:.95}],[{categoryName:'Thumb_Down',score:.95}]]};}})}};''',1)
mock='''()=>{Object.defineProperty(window,'isSecureContext',{value:true,configurable:true});const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;const c=canvas.getContext('2d');let n=0;const draw=()=>{c.fillStyle='#24364e';c.fillRect(0,0,640,480);c.fillStyle='#7890aa';c.fillRect((n++*7)%640,100,90,100);};draw();Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{window.__stream=canvas.captureStream(30);clearInterval(window.__timer);window.__timer=setInterval(draw,33);return __stream;}}});const create=AudioContext.prototype.createBufferSource;window.__sourceCount=0;AudioContext.prototype.createBufferSource=function(){window.__sourceCount++;return create.call(this);};}'''
def state(page,target):
    page.wait_for_function('(state)=>document.querySelector("#sound-status").dataset.state===state',arg=target,timeout=10000)
def setup(browser, viewport):
    page=browser.new_page(viewport=viewport);errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content(html,wait_until='load');page.wait_for_function('!!window.__test');page.evaluate(mock)
    return page,errors
checks=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
    page,errors=setup(browser,{'width':1280,'height':900})
    assert page.locator('#sound').is_disabled() and page.evaluate('__test.sound.context===null')
    page.locator('[data-preview=love]').click();assert page.evaluate('__test.sound.context===null');checks.append('No autoplay before Start Experience, including preview')
    page.locator('#start').click();state(page,'playing');page.wait_for_function("document.querySelector('#stage').dataset.mode==='rain'")
    initial=page.evaluate('''()=>{window.__originalSource=__test.sound.source;window.__originalContext=__test.sound.context;return {duration:__originalSource.buffer.duration,loop:__originalSource.loop,sampleRate:__originalSource.buffer.sampleRate,channels:__originalSource.buffer.numberOfChannels};}''')
    assert initial['loop'] and 15.9<initial['duration']<16.35 and initial['channels']==2,initial
    print('Decoded soundtrack:',initial,flush=True);checks.append('Actual MP3 decoded; one looping stereo source')
    for mode in ['love','disco','rain','disco']:
        page.locator(f'[data-preview={mode}]').click();page.wait_for_timeout(150)
        assert page.evaluate('__test.sound.source===__originalSource&&__test.sound.context===__originalContext&&__sourceCount===1')
    checks.append('Mode changes do not create or restart audio')
    page.locator('#sound').click();state(page,'paused');paused=page.evaluate('__originalContext.currentTime');page.wait_for_timeout(300)
    assert abs(page.evaluate('__originalContext.currentTime')-paused)<.05
    page.locator('#sound').click();state(page,'playing');page.wait_for_timeout(200)
    assert page.evaluate('__originalContext.currentTime')>paused+.1 and page.evaluate('__test.sound.source===__originalSource&&__sourceCount===1')
    checks.append('Pause/resume preserves source and playback position')
    page.locator('#volume').evaluate("e=>{e.value='25';e.dispatchEvent(new Event('input',{bubbles:true}));}");page.wait_for_timeout(150)
    assert page.locator('#volume-value').inner_text()=='25%' and abs(page.evaluate('__test.sound.gain.gain.value')-.25)<.02
    checks.append('Volume changes gain without recreating source')
    page.locator('#capture').click();page.wait_for_function("document.querySelector('#photo-dialog').open");assert page.evaluate("async()=>{const b=await fetch(document.querySelector('#photo-preview').src).then(r=>r.blob());return b.type==='image/png'&&b.size>1000}");page.locator('#close-photo').click();checks.append('PNG capture preserved')
    page.locator('#stop').click();assert page.evaluate("__stream.getTracks().every(t=>t.readyState==='ended')&&__test.recognizer.worker===null&&__test.sound.source===__originalSource&&__test.sound.state==='playing'")
    page.locator('#start').click();page.wait_for_function("document.querySelector('#camera-status').dataset.state==='live'");assert page.evaluate('__sourceCount===1&&__test.sound.source===__originalSource');checks.append('Stop/restart camera releases stream/worker but retains music')
    page.wait_for_function('__originalContext.currentTime>__originalSource.buffer.duration+0.75',timeout=23000)
    assert page.evaluate('__test.sound.state==="playing"&&__test.sound.source===__originalSource&&__sourceCount===1')
    energy=page.evaluate('''()=>{const a=new Float32Array(1024);__test.sound.analyser.getFloatTimeDomainData(a);return Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length)}''')
    assert energy>.001,energy;checks.append('Real audio remains active after natural loop boundary')
    assert not errors,errors;page.close()
    page,errors=setup(browser,{'width':390,'height':844})
    page.evaluate('''()=>{const f=window.fetch;window.fetch=(url,...args)=>String(url).startsWith('data:audio/')?Promise.resolve(new Response('',{status:404})):f(url,...args)}''')
    page.locator('#hero-start').click();state(page,'error');page.wait_for_function("document.querySelector('#stage').dataset.mode==='rain'");page.locator('[data-preview=disco]').click();page.wait_for_function("document.querySelector('#stage').dataset.mode==='disco'");assert page.locator('#capture').is_enabled();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');checks.append('Failed soundtrack does not interrupt simulated camera, gesture or visual preview; mobile layout fits 390px')
    assert not errors,errors;page.close();browser.close()
print(json.dumps({'browser':'headless Chromium','audio':initial,'post_loop_rms':energy,'checks':checks},indent=2),flush=True)
