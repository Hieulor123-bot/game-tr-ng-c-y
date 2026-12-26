import assert from 'node:assert/strict';
export async function dump({scene,T,world,player,cache,anim}){
 window.addEventListener=window.removeEventListener=()=>{};document.getElementById=()=>null;
 const {PlantingSystem}=await import('../client/src/systems/PlantingSystem.js');
 const {FarCrops}=await import('../client/src/systems/FarCrops.js');
 const camera=new T.PerspectiveCamera(55,16/9,.1,180);
 const system=new PlantingSystem({camera,plots:world.plots,player:player.instance,cache,cropAnimator:anim});
 for(const p of world.plots)p.getObjectByName('cropAnchor').clear();
 anim.cropObjects.clear();
 const fx=new FarCrops(scene,new T.Texture());
 const types='carrot wheat cabbage corn tomato watermelon pineapple grape'.split(' ');
 const garden=world.plots.map((p,i)=>({id:p.userData.id,status:'fruit_ready',seedType:types[i%8],growMs:60000,plantedAt:Date.now()-70000}));
 system.syncGarden(garden);
 camera.position.set(0,9,24);camera.lookAt(0,1,5);camera.updateMatrixWorld();
 const q={mode:'auto',lowPower:true};
 const start=Date.now(),samples=[],matrix=[],atlas=[];
 const tick=i=>{
   const t=performance.now();
   anim.update(1/60);world.update(1/60,player.position);system.update(start+i*1000/60);
   const a=performance.now();
   fx.update(system,camera,q,1,i*1000/60);
   const b=performance.now();
   scene.updateMatrixWorld();
   const end=performance.now();
   if(i>=500){samples.push(end-t);matrix.push(end-b);atlas.push(b-a)}
 };
 for(let i=0;i<4500;i++)tick(i);
 let visits=0;
 const original=T.Object3D.prototype.updateMatrixWorld;
 T.Object3D.prototype.updateMatrixWorld=function(force){visits++;return original.call(this,force)};
 try{scene.updateMatrixWorld()}finally{T.Object3D.prototype.updateMatrixWorld=original}
 global.gc?.();
 function stats(a){
   a.sort((x,y)=>x-y);
   return {mean:a.reduce((x,y)=>x+y)/a.length,p50:a[1999],p95:a[3799],p99:a[3959]};
 }
 console.log('PROFILE '+JSON.stringify({three:T.REVISION,visits,far:fx.count,frames:samples.length,all:stats(samples),matrix:stats(matrix),atlas:stats(atlas),memory:process.memoryUsage()}));
 fx.dispose();
}
