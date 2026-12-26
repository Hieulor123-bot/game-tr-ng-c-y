import assert from 'node:assert/strict'
export async function dump({scene,T,world,player,cache,anim}){
 window.addEventListener=window.removeEventListener=()=>{};document.getElementById=()=>null;
 const {PlantingSystem}=await import('../client/src/systems/PlantingSystem.js');
 const {Seasons}=await import('../client/src/environment/Seasons.js');
 const env=new Seasons(scene,world,cache);
 env.apply({coop:true,greenhouse:true,style:'mint'});
 const system=new PlantingSystem({camera:new T.PerspectiveCamera(),plots:world.plots,player:player.instance,cache,cropAnimator:anim});
 for(const p of world.plots)p.getObjectByName('cropAnchor').clear();
 anim.cropObjects.clear();
 const seed='carrot wheat cabbage corn tomato watermelon pineapple grape'.split(' ');
 const mem=[];
 for(let i=0;i<400;i++){
  const type=seed[i%8],t=Date.now();
  system.syncGarden(Array.from({length:8},(_,k)=>({id:'plot_'+(k+1),status:'growing',seedType:type,plantedAt:t-15000*(k%4),growMs:60000})));
  for(let f=0;f<80;f++){
   anim.update(1/60);env.update(1/60,player.position,i*604800000+f*16,true,{lowPower:true});scene.updateMatrixWorld();
  }
  system.syncGarden([]);
  assert.equal(system.visualByPlot.size,0);assert.equal(anim.cropObjects.size,0);
  if(i%50===49){global.gc?.();mem.push(process.memoryUsage().heapUsed)}
 }
 console.log('PASS 32000 scene updates, 3200 planted/cleared, no retained crop registrations. Heap samples',mem)
 env.dispose()
}
