// A classic worker is required by the MediaPipe WASM loader. The pinned worker
// build exposes Vision via importScripts (upstream issue #5479, June 2026).
// This function is serialized into a Blob so the standalone build also works.
export function inferenceWorker(){
  const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.36-rc.20260613';
  const MODEL='https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
  let task,vision,delegate='CPU',candidate=null,trialDone=false,samples=0,mean=0,trialCount=0,trialSum=0,busy=false,allowGPU=true;
  function options(d){return {runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.5,minHandPresenceConfidence:.5,minTrackingConfidence:.5,canvas:new OffscreenCanvas(1,1),baseOptions:{modelAssetPath:MODEL,delegate:d}};}
  async function create(d){return Vision.GestureRecognizer.createFromOptions(vision,options(d));}
  function close(t){try{t?.close();}catch{}}
  self.onmessage=async({data:m})=>{
    if(m.type==='init'){
      try{allowGPU=m.allowGPU!==false;importScripts(`${CDN}/vision_bundle.js`);vision=await Vision.FilesetResolver.forVisionTasks(`${CDN}/wasm`);task=await create('CPU');self.postMessage({type:'ready',delegate});}
      catch(e){self.postMessage({type:'error',message:String(e)});}return;
    }
    if(m.type!=='frame')return;
    if(busy||!task){m.bitmap.close();return;}busy=true;
    try{
      let result,start=performance.now(),duration;
      // Measure CPU first. Only try GPU if CPU is consistently too slow; retain
      // GPU only if its steady-state inference is meaningfully faster.
      try{result=(candidate||task).recognizeForVideo(m.bitmap,m.timestamp);duration=performance.now()-start;}
      catch(e){if(!candidate&&delegate==='CPU')throw e;close(candidate);candidate=null;if(delegate==='GPU'){close(task);task=await create('CPU');delegate='CPU';}trialDone=true;start=performance.now();result=task.recognizeForVideo(m.bitmap,m.timestamp);duration=performance.now()-start;}
      if(candidate){if(++trialCount>2)trialSum+=duration;if(trialCount>=8){if(trialSum/6<mean*.85){close(task);task=candidate;delegate='GPU';trialCount=0;}else close(candidate);candidate=null;trialDone=true;}}
      else if(!trialDone&&delegate==='CPU'){samples++;if(samples>3)mean+=(duration-mean)/(samples-3);}
      // GPU runtime degradation: recover to CPU instead of keeping a slow delegate.
      if(delegate==='GPU'&&!candidate){if(duration>Math.max(85,mean*1.25))trialCount++;else trialCount=0;if(trialCount>12){close(task);task=await create('CPU');delegate='CPU';trialDone=true;}}
      self.postMessage({type:'result',id:m.id,timestamp:m.timestamp,duration,delegate,result:{landmarks:result.landmarks,gestures:result.gestures}});
      if(allowGPU&&!trialDone&&!candidate&&samples>=14){trialDone=true;if(mean>42){try{candidate=await create('GPU');trialCount=0;trialSum=0;}catch{candidate=null;}}}
    }catch(e){self.postMessage({type:'error',message:String(e)});}finally{m.bitmap.close();busy=false;self.postMessage({type:'available'});}
  };
}
