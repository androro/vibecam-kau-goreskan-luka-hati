// Pure gesture classification and a hysteresis gate, independently testable.
const d = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const d3 = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const mid = (a,b) => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const normalize = (hand,aspect) => hand.map(p=>({x:p.x*aspect,y:p.y,z:(p.z||0)*aspect}));
const palmSize = h => Math.max(d(h[0],h[9]),d(h[5],h[17]),.0001);
function angle(a,b,c){
  const u=[a.x-b.x,a.y-b.y,a.z-b.z],v=[c.x-b.x,c.y-b.y,c.z-b.z];
  const mag=Math.hypot(...u)*Math.hypot(...v);
  return mag ? Math.acos(Math.max(-1,Math.min(1,u.reduce((s,x,i)=>s+x*v[i],0)/mag)))*180/Math.PI : 0;
}
function extended(h,i){
  return angle(h[i],h[i+1],h[i+2])>145 && angle(h[i+1],h[i+2],h[i+3])>140 && d3(h[0],h[i+3])>d3(h[0],h[i+1])*1.09;
}
function folded(h,i){
  return angle(h[i],h[i+1],h[i+2])<125 || (angle(h[i],h[i+1],h[i+2])<145 && d3(h[0],h[i+3])<d3(h[0],h[i+1])*1.03);
}
function rock(h){
  return extended(h,5)&&extended(h,17)&&folded(h,9)&&folded(h,13) && d(h[8],h[20])>palmSize(h)*.5;
}
function heart(a,b){
  const s=(palmSize(a)+palmSize(b))/2;
  const thumbs=mid(a[4],b[4]),indices=mid(a[8],b[8]);
  // Two distinct contact points, upper index fingers and lower thumbs.
  if(d(a[4],b[4])>s*.46 || d(a[8],b[8])>s*.50) return false;
  const height=thumbs.y-indices.y;
  if(height<s*.28 || height>s*2.4 || Math.abs(thumbs.x-indices.x)>s*.72) return false;
  const center=mid(thumbs,indices), ac=mid(a[5],a[17]),bc=mid(b[5],b[17]);
  // Hands must approach the heart from opposite sides, not merely overlap.
  if((ac.x-center.x)*(bc.x-center.x)>=0 || Math.abs(ac.x-bc.x)<s*.78) return false;
  if(Math.abs(ac.y-bc.y)>s*1.2) return false;
  // Reject two touching pinches and two straight parallel index fingers.
  if(d(a[4],a[8])<s*.30 || d(b[4],b[8])<s*.30) return false;
  return true;
}
const labels={idle:'Tidak ada gesture',rain:'Double Thumbs Down',love:'Heart Hands',disco:'Rock On'};
export function classifyGesture(result,aspect=1){
  const all=result?.landmarks||[],count=Math.min(2,all.length);
  if(count!==2 || all.some(h=>h.length!==21)) return {mode:'idle',count,label:labels.idle};
  const hands=all.map(h=>normalize(h,aspect));
  const down=(result.gestures||[]).slice(0,2).map(list=>list.some(g=>g.categoryName==='Thumb_Down' && g.score>=.60));
  let mode='idle';
  if(down.length===2&&down.every(Boolean)) mode='rain';
  else if(heart(...hands)) mode='love';
  else if(hands.every(rock)) mode='disco';
  return {mode,count,label:labels[mode]};
}
export class StabilityGate {
  constructor({enter=180,switchDelay=140,exit=420,minSamples=2}={}){Object.assign(this,{enter,switchDelay,exit,minSamples});this.reset();}
  reset(){this.active='idle';this.candidate='idle';this.since=0;this.samples=0;}
  update(next,now){
    if(next===this.active){this.candidate=next;this.since=now;this.samples=0;return this.active;}
    if(next!==this.candidate){this.candidate=next;this.since=now;this.samples=1;} else this.samples++;
    const delay=next==='idle'?this.exit:this.active==='idle'?this.enter:this.switchDelay;
    if(this.samples>=this.minSamples && now-this.since>=delay){this.active=next;this.samples=0;}
    return this.active;
  }
}
