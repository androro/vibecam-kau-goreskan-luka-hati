import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareLoop, SoundEngine} from '../src/audio.js';

function buffer(channels, length, rate) {
  const data = Array.from({length:channels},()=>new Float32Array(length));
  return {numberOfChannels:channels,length,sampleRate:rate,duration:length/rate,getChannelData:i=>data[i]};
}
test('loop trims short edge silence and crossfades the seam in each channel',()=>{
  const input=buffer(2,1000,1000);
  for(let ch=0;ch<2;ch++)for(let i=70;i<960;i++)input.getChannelData(ch)[i]=.25+ch*.1+(i-70)*.0001;
  const result=prepareLoop({createBuffer:buffer},input);
  assert.equal(result.length,878);assert.equal(result.numberOfChannels,2);
  for(let ch=0;ch<2;ch++){
    const a=result.getChannelData(ch);assert.ok(Math.abs(a[0]-a[a.length-1])<.001);
    assert.ok(Math.abs(a[11]-input.getChannelData(ch)[81])<1e-6);
  }
  assert.equal(input.getChannelData(0)[0],0);assert.equal(input.length,1000);
});
test('tiny clips remain valid without an invalid overlap',()=>{const input=buffer(1,4,1000);assert.equal(prepareLoop({createBuffer:buffer},input),input);});

test('one global source, no double start, same source on resume, clamped volume, graceful load failure',async()=>{
  const prevContext=globalThis.AudioContext,prevFetch=globalThis.fetch;
  let instances=0,starts=0,stops=0,requests=0,fail=false;
  class Context {
    constructor(){instances++;this.state='suspended';this.currentTime=0;this.sampleRate=1000;this.destination={};}
    resume(){this.state='running';return Promise.resolve();}
    suspend(){this.state='suspended';return Promise.resolve();}
    close(){this.state='closed';return Promise.resolve();}
    decodeAudioData(){const b=buffer(1,1000,1000);b.getChannelData(0).fill(.2);return Promise.resolve(b);}
    createBuffer(...args){return buffer(...args);}
    createBufferSource(){return {connect(){},disconnect(){},start(){starts++;},stop(){stops++;}};}
    createAnalyser(){return {connect(){},frequencyBinCount:512,getByteFrequencyData(a){a.fill(100);}};}
    createGain(){return {connect(){},gain:{value:1,setTargetAtTime(v){this.value=v;}}};}
  }
  globalThis.AudioContext=Context;globalThis.fetch=async()=>{requests++;return fail?{ok:false,status:404}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};};
  try{
    const states=[],sound=new SoundEngine(s=>states.push(s));assert.equal(instances,0);
    const first=sound.start();assert.equal(sound.start(),first);assert.equal(await first,true);
    const source=sound.source;assert.equal(source.loop,true);assert.equal(starts,1);assert.equal(requests,1);
    await sound.start();await sound.pause();assert.equal(sound.state,'paused');await sound.start();assert.equal(sound.source,source);assert.equal(starts,1);assert.equal(instances,1);
    sound.setVolume(2);assert.equal(sound.gain.gain.value,1);sound.setVolume(-1);assert.equal(sound.gain.gain.value,0);assert.equal(sound.pulse(100),null);
    await sound.dispose();assert.equal(stops,1);assert.equal(sound.context,null);
    fail=true;const broken=new SoundEngine();assert.equal(await broken.start(),false);assert.equal(broken.state,'error');assert.equal(broken.source,null);
    fail=false;assert.equal(await broken.start(),true);assert.equal(starts,2);await broken.dispose();assert.equal(stops,2);
  }finally{globalThis.AudioContext=prevContext;globalThis.fetch=prevFetch;}
});
