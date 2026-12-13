import {Camera,Recognizer} from './camera.js';
import {classifyGesture,StabilityGate} from './gestures.js';
import {Effects} from './effects.js';
import {SoundEngine} from './audio.js';
import {captureFrame} from './snapshot.js';
import {PRESETS,QualityController} from './quality.js';
import {Diagnostics} from './diagnostics.js';
const $=id=>document.getElementById(id);
const ui=Object.fromEntries(['stage','video','placeholder','placeholder-title','placeholder-copy','hero-start','camera-status','camera-status-text','mode-name','stage-label','resolution','gesture-status','gesture-detail','hand-one','hand-two','hand-count','start','stop','sound','sound-icon','sound-label','capture','notice','auto','photo-dialog','photo-preview','download','capture-flash','close-photo','effects'].map(id=>[id,$(id)]));
const cards=[...document.querySelectorAll('[data-preview]')];
const modes={idle:'NO EFFECT',rain:'RAIN APOCALYPSE',love:'LOVE EXPLOSION',disco:'DISCO OVERLOAD'};
const modeLabels={rain:'Double Thumbs Down',love:'Heart Hands',disco:'Rock On'};
const effects=new Effects(ui.effects,ui.stage),sound=new SoundEngine(updateSoundUI),recognizer=new Recognizer(),gate=new StabilityGate({exit:650});
const diagnostics=new Diagnostics(ui.video),quality=new QualityController(matchMedia('(max-width: 650px)').matches?0:1,true);
const debug=$('diagnostics'),qualitySelect=$('quality'),adaptive=$('adaptive'),flashToggle=$('flashes');
qualitySelect.value=String(quality.level);effects.setQuality(PRESETS[quality.level]);recognizer.configure(PRESETS[quality.level]);
const camera=new Camera(ui.video,()=>{stopCamera();notice('Kamera terputus. Sambungkan ulang atau mulai kamera lagi.');});
let state='offline',session=0,ready=false,manual=null,current='idle',frameId=0,count=0,observed='idle',photoURL=null,lastStatus='',capturing=false,mlError=false,lastDetection=0,backend='off',delegate='—',lastMeasure=0;
function notice(message=''){ui.notice.hidden=!message;ui.notice.textContent=message;}
function updateState(){
  const live=state==='live';ui['camera-status'].dataset.state=state;ui['camera-status-text'].textContent={offline:'OFFLINE',loading:'CONNECTING',live:'LIVE'}[state];
  ui.start.disabled=state!=='offline';ui['hero-start'].disabled=state!=='offline';ui['hero-start'].hidden=state!=='offline';ui.stop.disabled=state==='offline';ui.capture.disabled=!live||capturing;ui.placeholder.hidden=live;ui.stage.classList.toggle('camera-live',live);
  ui['placeholder-title'].textContent=state==='loading'?'Connecting your camera…':manual?'Preview your vibe.':'Your vibe starts here.';
  ui['placeholder-copy'].textContent=state==='loading'?'Izinkan akses kamera pada browser.':manual?'Demo efek visual tanpa webcam.':'Aktifkan kamera, lalu tunjukkan gesture dengan kedua tangan.';
  ui['stage-label'].textContent=manual?'MANUAL PREVIEW':'MIRROR VIEW';ui.auto.disabled=!manual;
  ui.resolution.textContent=live&&ui.video.videoWidth?`${ui.video.videoWidth} × ${ui.video.videoHeight}`:'— × —';
  updateDetection();
}
function updateDetection(){
  let title,detail;
  if(manual){title=`Preview · ${modes[manual]}`;detail='Mode manual. Kembali ke otomatis untuk mendeteksi gesture.';}
  else if(state==='offline'){title='Kamera belum aktif';detail='Tunjukkan kedua tangan untuk memulai.';}
  else if(state==='loading'){title='Menunggu izin kamera';detail='Izinkan akses untuk melanjutkan.';}
  else if(mlError){title='Deteksi tidak tersedia';detail='Kamera tetap aktif. Gunakan preview manual.';}
  else if(!ready){title='Menyiapkan detektor tangan…';detail='Memuat model MediaPipe.';}
  else if(current!=='idle'){title=modeLabels[current];detail=observed===current?'Gesture stabil · efek aktif':'Menunggu konfirmasi gesture berikutnya…';}
  else if(count===2){title=observed==='idle'?'Dua tangan terdeteksi':modeLabels[observed];detail=observed==='idle'?'Coba salah satu gesture di panduan.':'Tahan gesture sebentar…';}
  else {title=count?'Satu tangan terdeteksi':'Mencari kedua tangan…';detail='Pastikan kedua tangan masuk ke dalam frame.';}
  const key=`${title}|${detail}|${count}`;if(key===lastStatus)return;lastStatus=key;ui['gesture-status'].textContent=title;ui['gesture-detail'].textContent=detail;ui['hand-one'].classList.toggle('on',count>=1);ui['hand-two'].classList.toggle('on',count>=2);ui['hand-count'].textContent=`${count}/2`;
}
function applyMode(mode){if(mode===current)return;current=mode;ui.stage.dataset.mode=mode;ui['mode-name'].textContent=modes[mode];effects.setMode(mode);for(const card of cards)card.classList.toggle('active',card.dataset.preview===mode);updateDetection();}
function setManual(mode){manual=mode;gate.reset();observed='idle';for(const card of cards)card.setAttribute('aria-pressed',String(mode===card.dataset.preview));applyMode(mode||'idle');updateState();ensureLoop();}
function ensureLoop(){if(!document.hidden&&!frameId&&(state==='live'||manual||effects.running))frameId=requestAnimationFrame(tick);}
function tick(now){frameId=0;if(document.hidden||state!=='live'&&!manual&&!effects.running)return;
  const t=performance.now();effects.frame(now,current==='disco'||effects.outgoing?.mode==='disco'?sound.pulse(now):null);diagnostics.render(now,performance.now()-t);
  if(state==='live'&&ready&&now-lastDetection>1600&&(count!==0||(!manual&&current!=='idle'))){count=0;observed='idle';gate.reset();if(!manual)applyMode('idle');updateDetection();}
  ensureLoop();
}
function applyQuality(p){effects.setQuality(p);recognizer.configure(p);$('effective-quality').textContent=p.name+(quality.level!==quality.max?' · adaptive':'');}
function showMetrics(m=diagnostics.snapshot){const fmt=(n,d=0)=>n==null?'—':n.toFixed(d);$('metric-camera').textContent=fmt(m.cameraFPS,1);$('metric-render').textContent=state==='live'||manual||effects.running?fmt(m.fps,1):'—';$('metric-gesture').textContent=fmt(m.gestureFPS,1);$('metric-inference').textContent=fmt(m.inferenceMs,1);$('metric-latency').textContent=fmt(m.latencyMs,1);$('metric-frame').textContent=fmt(m.frameMs,2);$('metric-particles').textContent=String(effects.count);$('metric-backend').textContent=backend==='worker'?'Web Worker':backend==='main'?'Main thread (fallback)':backend==='loading'?'Loading fallback':'—';$('metric-delegate').textContent=delegate;$('metric-canvas').textContent=`${ui.effects.width} × ${ui.effects.height}`;$('metric-input').textContent=recognizer.input.width>1?`${recognizer.input.width} × ${recognizer.input.height}`:'—';}
function metricsTick(){const now=performance.now(),m=diagnostics.measure(now);if(!document.hidden&&(state==='live'||manual||effects.running)){if(!effects.running&&!ready&&m.fps>10)quality.baseline=Math.min(60,Math.max(30,m.fps));const next=effects.running||ready?quality.update({fps:m.fps,frameMs:m.frameMs,inferenceMs:m.inferenceMs},now):null;if(next)applyQuality(next);}if(debug.open)showMetrics(m);}
function onResult(data){if(state!=='live'||document.hidden)return;diagnostics.inference(data.duration,data.latency);if(data.latency>850)return;lastDetection=performance.now();const gesture=classifyGesture(data.result,data.aspect);count=gesture.count;observed=gesture.mode;if(!manual)applyMode(gate.update(observed,data.timestamp));updateDetection();}
function detectorStatus(s){backend=s.backend;delegate=s.delegate;ready=backend==='worker'||backend==='main';if(ready)lastDetection=performance.now();updateDetection();}
function detectorError(e){console.error(e);ready=false;mlError=true;backend='off';delegate='—';count=0;observed='idle';if(!manual)applyMode('idle');notice('Deteksi tangan gagal dimuat. Periksa akses CDN, lalu Stop dan Start kamera. Preview manual tetap tersedia.');updateDetection();}
function cameraMessage(e){switch(e.name){case 'NotAllowedError':case 'PermissionDeniedError':return 'Izin kamera ditolak. Aktifkan izin kamera pada pengaturan situs, lalu coba lagi.';case 'NotFoundError':return 'Tidak ditemukan kamera yang tersedia.';case 'NotReadableError':return 'Kamera sedang digunakan aplikasi lain atau tidak dapat diakses.';case 'OverconstrainedError':return 'Pengaturan kamera tidak didukung perangkat ini.';default:return e.message||'Tidak dapat mengaktifkan kamera.';}}
async function startCamera(){
  if(state!=='offline')return;void sound.start();const token=++session;notice();ready=false;mlError=false;count=0;observed='idle';setManual(null);state='loading';updateState();
  try{const started=await camera.start();if(token!==session||!started)return;state='live';diagnostics.reset();diagnostics.startCamera();updateState();ensureLoop();}
  catch(e){if(token!==session)return;stopCamera();notice(cameraMessage(e));return;}
  recognizer.start(ui.video,{onResult,onStatus:detectorStatus,onError:detectorError});
}
function stopCamera(){++session;recognizer.stop();camera.stop();diagnostics.stopCamera();diagnostics.reset();if(frameId){cancelAnimationFrame(frameId);frameId=0;}state='offline';ready=false;mlError=false;count=0;observed='idle';backend='off';delegate='—';setManual(null);effects.setMode('idle',true);if(frameId){cancelAnimationFrame(frameId);frameId=0;}notice();updateState();if(debug.open)showMetrics({});}
function releasePhoto(){if(photoURL){URL.revokeObjectURL(photoURL);photoURL=null;}ui['photo-preview'].removeAttribute('src');ui.download.removeAttribute('href');}
async function capture(){if(state!=='live'||capturing)return;capturing=true;updateState();const token=session;try{const blob=await captureFrame(ui.video,ui.effects,ui.stage);if(token!==session)return;releasePhoto();photoURL=URL.createObjectURL(blob);ui['photo-preview'].src=photoURL;ui.download.href=photoURL;ui.download.download=`VibeCam-${new Date().toISOString().replace(/[:.]/g,'-')}.png`;ui['capture-flash'].classList.remove('flash');void ui['capture-flash'].offsetWidth;ui['capture-flash'].classList.add('flash');if(!ui['photo-dialog'].open)ui['photo-dialog'].showModal();}catch(e){notice(e.message);}finally{capturing=false;updateState();}}
ui.start.addEventListener('click',startCamera);ui['hero-start'].addEventListener('click',startCamera);ui.stop.addEventListener('click',stopCamera);ui.capture.addEventListener('click',capture);
function updateSoundUI(state){
  const playing=state==='playing',loading=state==='loading',error=state==='error';
  ui.sound.disabled=state==='idle'||loading;ui.sound.setAttribute('aria-pressed',String(playing));
  ui.sound.setAttribute('aria-label',playing?'Pause soundtrack':'Play soundtrack');
  ui.sound.title=playing?'Pause soundtrack':error?'Coba muat ulang soundtrack':'Play soundtrack';
  ui['sound-label'].textContent=loading?'Loading…':playing?'Pause':error?'Retry':'Play';
  ui['sound-icon'].setAttribute('href',playing?'#i-pause':'#i-play');
  $('sound-status').textContent={idle:'Mulai experience untuk memutar musik.',loading:'Menyiapkan soundtrack…',playing:'Playing · continuous loop',paused:'Paused · lanjut dari posisi terakhir',error:'Audio tidak tersedia. Kamera & efek tetap berjalan.'}[state];
  $('sound-status').dataset.state=state;
}
ui.sound.addEventListener('click',()=>{void sound.toggle();});
$('volume').addEventListener('input',e=>{const value=Number(e.target.value);sound.setVolume(value/100);$('volume-value').textContent=`${value}%`;});
for(const card of cards)card.addEventListener('click',()=>{setManual(manual===card.dataset.preview?null:card.dataset.preview);if(manual&&ui.stage.getBoundingClientRect().bottom<0)ui.stage.scrollIntoView({behavior:effects.reduced?'instant':'smooth',block:'center'});});
ui.auto.addEventListener('click',()=>setManual(null));ui.video.addEventListener('loadedmetadata',updateState);ui['close-photo'].addEventListener('click',()=>ui['photo-dialog'].close());ui['photo-dialog'].addEventListener('close',releasePhoto);
qualitySelect.addEventListener('change',()=>applyQuality(quality.set(Number(qualitySelect.value),adaptive.checked,performance.now())));adaptive.addEventListener('change',()=>applyQuality(quality.set(Number(qualitySelect.value),adaptive.checked,performance.now())));flashToggle.addEventListener('change',()=>{effects.flashes=flashToggle.checked;});
debug.addEventListener('toggle',()=>{if(debug.open){const hw=diagnostics.hardwareInfo();$('metric-cpu').textContent=hw.cores?`${hw.cores} logical cores${hw.ram?` · ~${hw.ram} GB RAM`:''}`:'Tidak tersedia';$('metric-gpu').textContent=hw.gpu;showMetrics();}});
const metricsTimer=setInterval(metricsTick,1000);
window.addEventListener('pagehide',()=>{stopCamera();void sound.dispose();releasePhoto();clearInterval(metricsTimer);});window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});document.addEventListener('visibilitychange',()=>{diagnostics.reset();if(document.hidden){if(frameId)cancelAnimationFrame(frameId);frameId=0;effects.last=0;}else{gate.reset();lastDetection=performance.now();ensureLoop();}});
applyQuality(PRESETS[quality.level]);updateState();updateSoundUI(sound.state);
