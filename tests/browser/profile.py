"""Optional process CPU/JS heap profiling with the synthetic fixture from benchmark.py.
Usage: python tests/browser/profile.py v1.html v2.html out-dir
"""
from pathlib import Path
exec(Path(__file__).with_name('benchmark.py').read_text().split("res={'environment'")[0])
from time import perf_counter
profiles=[]
with sync_playwright() as p:
 for path in ([NEW] if os.environ.get("VIBECAM_PROFILE_PRESET") else [OLD,NEW]):
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage']);v2=path==NEW;page,err=load(b,path,{'width':1280,'height':960},True);page.evaluate(MOCK)
  if v2:
   page.locator('#adaptive').uncheck();page.locator('#quality').select_option(os.environ.get('VIBECAM_PROFILE_PRESET','1'))
  else:page.evaluate('()=>{__test.recognizer.load=async()=>{__test.recognizer.instance='+MODEL+';return __test.recognizer.instance}}')
  page.locator('#start').click();page.wait_for_function("document.querySelector('#stage').dataset.mode==='rain'",timeout=7000);page.wait_for_timeout(700)
  cdp=b.new_browser_cdp_session();pcdp=page.context.new_cdp_session(page);pcdp.send('Performance.enable');gpu=cdp.send('SystemInfo.getInfo')['gpu'];before=cdp.send('SystemInfo.getProcessInfo')['processInfo'];m0={m['name']:m['value'] for m in pcdp.send('Performance.getMetrics')['metrics']};t=perf_counter();r=sample(page,3000);elapsed=perf_counter()-t;after=cdp.send('SystemInfo.getProcessInfo')['processInfo'];m1={m['name']:m['value'] for m in pcdp.send('Performance.getMetrics')['metrics']};prior={a['id']:a['cpuTime'] for a in before};deltas=[{'type':a['type'],'cpuSeconds':round(a['cpuTime']-prior[a['id']],3)} for a in after if a['id'] in prior];profile={'version':'v2' if v2 else 'v1','preset':os.environ.get('VIBECAM_PROFILE_PRESET','1') if v2 else 'original','elapsedSeconds':round(elapsed,3),'browserProcessCpuSeconds':round(sum(a['cpuSeconds'] for a in deltas),3),'processCpuDeltas':deltas,'mainThreadTaskSeconds':round(m1.get('TaskDuration',0)-m0.get('TaskDuration',0),3),'mainJsHeapBeforeBytes':m0.get('JSHeapUsedSize'),'mainJsHeapAfterBytes':m1.get('JSHeapUsedSize'),'gpuFeatureStatus':gpu.get('featureStatus'),'gpuDevices':gpu.get('devices'),'sample':r};profiles.append(profile);print(json.dumps(profile),flush=True);page.locator('#stop').click();b.close()
(OUT/('cpu-profile-performance.json' if os.environ.get('VIBECAM_PROFILE_PRESET') else 'cpu-profile.json')).write_text(json.dumps(profiles,indent=2))
