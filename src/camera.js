import {inferenceWorker} from './inference-worker.js';
// Camera lifecycle is separate from ML inference. No microphone is requested.
export class Camera {
  constructor(video,onEnded){this.video=video;this.onEnded=onEnded;this.stream=null;this.generation=0;}
  async start(){
    this.stop();const generation=this.generation;
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia) throw new Error('Kamera memerlukan HTTPS atau localhost pada browser yang mendukung webcam.');
    const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'user'},width:{ideal:960},height:{ideal:720},frameRate:{ideal:30,max:30}}});
    if(generation!==this.generation){stream.getTracks().forEach(t=>t.stop());return false;}
    this.stream=stream;this.video.srcObject=stream;
    for(const track of stream.getVideoTracks()) track.addEventListener('ended',()=>{if(this.stream===stream)this.onEnded?.();},{once:true});
    try{await this.video.play();}catch(e){if(generation!==this.generation)return false;this.stop();throw e;}
    return generation===this.generation;
  }
  stop(){this.generation++;const stream=this.stream;this.stream=null;if(stream)stream.getTracks().forEach(t=>t.stop());this.video.pause();this.video.srcObject=null;}
}
// Legacy main-thread fallback preserves the original pinned model and package.
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
export class Recognizer {
  constructor(){this.generation=0;this.timer=0;this.worker=null;this.instance=null;this.backend='off';this.delegate='—';this.input=document.createElement('canvas');this.input.width=this.input.height=1;this.ctx=this.input.getContext('2d',{alpha:false});this.rate=18;this.size=416;this.busy=false;this.interval=1000/18;this.seq=0;this.lastVideo=-1;this.lastRun=-Infinity;this.lastResult=0;}
  configure(p){this.rate=p.rate;this.size=p.input;this.interval=1000/p.rate;}
  async start(video,{onResult,onStatus,onError}){
    this.stop();const gen=this.generation;this.video=video;this.onResult=onResult;this.onStatus=onStatus;this.onError=onError;this.lastVideo=-1;this.lastRun=-Infinity;this.lastResult=performance.now();this.interval=1000/this.rate;
    try{if(!window.Worker||!window.OffscreenCanvas||!window.createImageBitmap)throw Error('Worker capability unavailable');await this.startWorker(gen);if(gen!==this.generation)return;this.backend='worker';}
    catch(e){if(gen!==this.generation)return;this.disposeWorker();console.warn('VibeCam worker fallback:',e.message);try{await this.startMain(gen);}catch(err){if(gen===this.generation)this.onError?.(err);return;}}
    if(gen!==this.generation)return;this.status();this.schedule(gen,0);
  }
  status(){this.onStatus?.({backend:this.backend,delegate:this.delegate});}
  startWorker(gen){return new Promise((resolve,reject)=>{
    let settled=false;const url=URL.createObjectURL(new Blob([`(${inferenceWorker.toString()})();`],{type:'text/javascript'}));
    try{this.worker=new Worker(url);}catch(e){URL.revokeObjectURL(url);reject(e);return;}this.workerURL=url;
    const fail=e=>{if(gen!==this.generation)return;if(!settled){settled=true;clearTimeout(this.initTimeout);reject(e);}else this.recover(gen,e);};
    this.cancelInit=()=>{if(!settled){settled=true;reject(Error('Cancelled'));}};
    this.initTimeout=setTimeout(()=>fail(Error('Worker model load timeout')),20000);
    this.worker.onerror=e=>fail(Error(e.message||'Worker error'));this.worker.onmessageerror=()=>fail(Error('Worker message error'));
    this.worker.onmessage=({data:m})=>{if(gen!==this.generation)return;if(m.type==='ready'){if(settled)return;settled=true;clearTimeout(this.initTimeout);this.cancelInit=null;this.delegate=m.delegate;this.busy=false;resolve();}else if(m.type==='error'){fail(Error(m.message));}else if(m.type==='result'){if(m.id!==this.seq)return;this.receive(m.result,m.duration,m.timestamp,this.aspect,m.delegate);}else if(m.type==='available'){this.busy=false;clearTimeout(this.watchdog);}};
    this.worker.postMessage({type:'init',allowGPU:true});
  });}
  async startMain(gen){this.backend='loading';this.status();const {FilesetResolver,GestureRecognizer}=await import(`${CDN}/vision_bundle.mjs`);if(gen!==this.generation)return;const vision=await FilesetResolver.forVisionTasks(`${CDN}/wasm`);if(gen!==this.generation)return;
    const options={runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.5,minHandPresenceConfidence:.5,minTrackingConfidence:.5};let task,delegate='CPU';try{task=await GestureRecognizer.createFromOptions(vision,{...options,baseOptions:{modelAssetPath:MODEL,delegate}});}catch{if(gen!==this.generation)return;delegate='GPU';task=await GestureRecognizer.createFromOptions(vision,{...options,baseOptions:{modelAssetPath:MODEL,delegate}});}
    if(gen!==this.generation){task?.close();return;}this.instance=task;this.backend='main';this.delegate=delegate;this.busy=false;
  }
  async recover(gen,e){if(gen!==this.generation||this.recovering)return;this.recovering=true;clearTimeout(this.timer);this.disposeWorker();console.warn('VibeCam inference recovery:',e.message);try{await this.startMain(gen);if(gen===this.generation){this.status();this.schedule(gen,0);}}catch(err){if(gen===this.generation)this.onError?.(err);}finally{if(gen===this.generation)this.recovering=false;}}
  schedule(gen,delay){clearTimeout(this.timer);if(gen===this.generation)this.timer=setTimeout(()=>this.tick(gen),delay);}
  async tick(gen){if(gen!==this.generation)return;const v=this.video,now=performance.now();
    if(document.hidden||this.busy||v.readyState<2||!v.videoWidth||v.currentTime===this.lastVideo||now-this.lastRun<this.interval-2){this.schedule(gen,document.hidden?250:Math.max(8,Math.min(20,this.interval-(now-this.lastRun))));return;}
    this.lastVideo=v.currentTime;this.lastRun=now;const scale=Math.min(1,this.size/Math.max(v.videoWidth,v.videoHeight)),w=Math.max(1,Math.round(v.videoWidth*scale)),h=Math.max(1,Math.round(v.videoHeight*scale));this.aspect=w/h;this.busy=true;
    try{if(this.input.width!==w||this.input.height!==h){this.input.width=w;this.input.height=h;}this.ctx.drawImage(v,0,0,w,h);
      if(this.backend==='worker'){const bitmap=await createImageBitmap(this.input);if(gen!==this.generation||!this.worker){bitmap.close();return;}try{this.worker.postMessage({type:'frame',id:++this.seq,timestamp:now,bitmap},[bitmap]);}catch(e){bitmap.close();throw e;}this.watchdog=setTimeout(()=>this.recover(gen,Error('Inference timeout')),20000);}
      else if(this.instance){const start=performance.now(),result=this.instance.recognizeForVideo(this.input,now);this.receive(result,performance.now()-start,now,this.aspect,this.delegate);this.busy=false;}
      else this.busy=false;
    }catch(e){this.busy=false;if(gen!==this.generation)return;if(this.backend==='worker'){this.recover(gen,e);return;}this.onError?.(e);return;}
    if(gen===this.generation)this.schedule(gen,Math.max(8,this.interval-(performance.now()-now)));
  }
  receive(result,duration,timestamp,aspect,delegate){if(delegate!==this.delegate){this.delegate=delegate;this.status();}const target=1000/this.rate;this.interval=Math.max(target,Math.min(220,this.interval*.8+Math.max(target,duration*(this.backend==='main'?2.8:1.12))*.2));this.lastResult=performance.now();this.onResult?.({result,duration,timestamp,aspect,latency:this.lastResult-timestamp});}
  disposeWorker(){clearTimeout(this.initTimeout);clearTimeout(this.watchdog);this.cancelInit?.();this.cancelInit=null;this.worker?.terminate();this.worker=null;if(this.workerURL)URL.revokeObjectURL(this.workerURL);this.workerURL=null;this.busy=false;}
  stop(){this.generation++;clearTimeout(this.timer);this.disposeWorker();try{this.instance?.close();}catch{}this.instance=null;this.backend='off';this.delegate='—';this.recovering=false;this.video=null;this.input.width=this.input.height=1;}
}
