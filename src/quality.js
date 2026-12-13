export const PRESETS = Object.freeze([
  Object.freeze({name:'Performance',pixels:260000,dpr:1,rate:15,input:320,rain:155,hearts:95,splash:65,spark:36,drops:12,beams:4,ball:18}),
  Object.freeze({name:'Balanced',pixels:550000,dpr:1.25,rate:18,input:416,rain:300,hearts:175,splash:120,spark:65,drops:20,beams:6,ball:30}),
  Object.freeze({name:'Ultra',pixels:1000000,dpr:1.5,rate:20,input:512,rain:520,hearts:340,splash:200,spark:110,drops:32,beams:8,ball:42})
]);
// Preset is an upper bound. Hysteresis avoids resizing every time FPS changes.
export class QualityController {
  constructor(max=1,adaptive=true){this.max=max;this.level=max;this.adaptive=adaptive;this.bad=0;this.good=0;this.last=-Infinity;this.baseline=60;}
  set(max,adaptive,now=0){this.max=max;this.level=max;this.adaptive=adaptive;this.bad=this.good=0;this.last=now;return PRESETS[this.level];}
  update({fps,frameMs,inferenceMs},now){if(!this.adaptive||!fps||now-this.last<2500)return null;const target=Math.min(60,this.baseline);const slow=fps<target*.83||frameMs>1000/target*.8||(inferenceMs!=null&&inferenceMs>75);const fast=fps>=target*.96&&frameMs<1000/target*.52&&(inferenceMs==null||inferenceMs<52);this.bad=slow?this.bad+1:0;this.good=fast?this.good+1:0;let next=this.level;if(this.bad>=2)next=Math.max(0,this.level-1);else if(this.good>=8)next=Math.min(this.max,this.level+1);if(next===this.level)return null;this.level=next;this.bad=this.good=0;this.last=now;return PRESETS[next];}
}
