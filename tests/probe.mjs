import assert from 'node:assert/strict';
import {GpuTimer,FrameProbe} from '../client/src/core/FrameProbe.js';
import {GameLoop} from '../client/src/core/GameLoop.js';
import {DebugPerf} from '../client/src/core/DebugPerf.js';
let ready=false,disjoint=false,deleted=0;
const gl={drawingBufferWidth:3840,drawingBufferHeight:2160,
 getExtension:()=>({}),getQuery:()=>null,createQuery:()=>({}),isContextLost:()=>false,
 QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,beginQuery(){},endQuery(){},getParameter:()=>disjoint,
 getQueryParameter(q,p){if(p===1)return ready;assert(ready&&!disjoint);return 3500000},
 deleteQuery(){deleted++}};
const t=new GpuTimer(gl),values=[];
assert(t.begin(values));t.end();assert(!t.begin(values));
ready=true;t.begin(values);assert.deepEqual(values,[3.5]);assert.equal(deleted,1);
t.frames=0;assert(t.begin(values));t.end();disjoint=true;t.begin(values);
assert.deepEqual(values,[]);assert.equal(deleted,2);
assert(!new GpuTimer(null).begin([]));
console.log('PASS query lifecycle, deferred poll, disjoint and unsupported (mock GL)');
const game={renderer:{instance:{getContext:()=>gl,info:{render:{calls:4,triangles:23},memory:{textures:3}}}},farCrops:{count:9},gameLoop:{limit:0},update(){},render(){}};
const p=new FrameProbe(game);
p.sample(123,1,2);
for(let i=1;i<90;i++)assert.equal(p.sample(i,1,2),null);
const s=p.sample(90,1,2);
assert.deepEqual([s.p50,s.p95,s.p99,s.gpuMedianMs,s.width,s.height],[45,86,90,null,3840,2160]);
p.sample(3,1,2);gl.drawingBufferWidth=1600;p.sample(8,1,2);assert.equal(p.frames.length,0);
globalThis.document={hidden:false,addEventListener(){},removeEventListener(){}};
globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
const loop=game.gameLoop=new GameLoop(game);
loop.running=true;loop.lastTime=0;
for(let i=1;i<=91;i++)loop.loop(20*i);
assert.equal(loop.stats.fps,50);
game.panelOpen=true;loop.loop(2000);loop.loop(7000);
game.panelOpen=false;loop.loop(8000);assert.equal(loop.probe.frames.length,0);
loop.loop(8020);assert.equal(loop.probe.frames.length,1);
document.hidden=true;loop.onVisibilityChange();assert.equal(loop.probe.frames.length,0);
loop.dispose();
console.log('PASS frame percentiles, resize, panel, hidden and resume (synthetic timing)');
let writes=0;
const debug=Object.assign(Object.create(DebugPerf.prototype),{enabled:true,next:0,renderer:game.renderer,panel:{style:{},set textContent(s){writes++}}});
for(let i=0;i<120;i++)debug.update(s,i*1000/120);
assert.equal(writes,4);console.log('PASS 4 debug text writes for 120 simulated frames');
