import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyGesture,StabilityGate} from '../src/gestures.js';
const blank=()=>Array.from({length:21},()=>({x:0,y:0,z:0}));
const sample=(landmarks,gestures=[])=>({landmarks,gestures});
const down=[{categoryName:'Thumb_Down',score:.9}];
test('two high-confidence thumbs down, never one',()=>{assert.equal(classifyGesture(sample([blank(),blank()],[down,down])).mode,'rain');assert.equal(classifyGesture(sample([blank()],[down])).mode,'idle');assert.equal(classifyGesture(sample([blank(),blank()],[down,[{categoryName:'Thumb_Down',score:.4}]])).mode,'idle');});
function heartPair(){const a=blank(),b=blank();const coords={0:[.31,.7],5:[.30,.48],9:[.26,.48],13:[.23,.49],17:[.20,.52],4:[.50,.62],8:[.50,.40]};for(const [i,[x,y]] of Object.entries(coords)){a[i]={x,y,z:0};b[i]={x:1-x,y,z:0};}return [a,b];}
test('heart requires two aligned tips with opposite palms',()=>{let [a,b]=heartPair();assert.equal(classifyGesture(sample([a,b])).mode,'love');assert.equal(classifyGesture(sample([b,a])).mode,'love');b[4].x=.8;assert.equal(classifyGesture(sample([a,b])).mode,'idle');});
test('heart rejects touching pinch',()=>{const [a,b]=heartPair();a[8]={...a[4]};b[8]={...b[4]};assert.equal(classifyGesture(sample([a,b])).mode,'idle');});
function rockHand(offset){const h=blank(),p=(i,x,y)=>h[i]={x:x+offset,y,z:0};p(0,.25,.7);for(const [idx,x] of [[5,.18],[17,.32]]){p(idx,x,.51);p(idx+1,x,.42);p(idx+2,x,.33);p(idx+3,x,.24);}for(const [idx,x] of [[9,.22],[13,.27]]){p(idx,x,.5);p(idx+1,x,.41);p(idx+2,x+.035,.44);p(idx+3,x+.012,.49);}return h;}
test('rock requires extended index and pinky, folded middle and ring on both hands',()=>{const a=rockHand(0),b=rockHand(.45);assert.equal(classifyGesture(sample([a,b])).mode,'disco');b[11]={x:.67,y:.33,z:0};b[12]={x:.67,y:.24,z:0};assert.equal(classifyGesture(sample([a,b])).mode,'idle');});
test('stability ignores transient gesture and switches directly',()=>{const g=new StabilityGate();assert.equal(g.update('rain',0),'idle');assert.equal(g.update('idle',80),'idle');assert.equal(g.update('rain',100),'idle');assert.equal(g.update('rain',280),'rain');assert.equal(g.update('love',300),'rain');assert.equal(g.update('love',440),'love');assert.equal(g.update('idle',500),'love');assert.equal(g.update('idle',920),'idle');});
test('reset clears a previous active gesture',()=>{const g=new StabilityGate();g.update('rain',0);g.update('rain',200);g.reset();assert.equal(g.active,'idle');});
