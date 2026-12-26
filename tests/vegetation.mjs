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
 const field=world.meadow,q={mode:'high'};
 system.vegetationWind=field.wind;
 const snapshot=()=>JSON.stringify([...system.stateByPlot]);
 const original=snapshot();
 let t=0;
 const draw=(weather='clear')=>{
  field.update(camera,q,t+=.2,weather);
  fx.update(system,camera,q,1,t*1000);
 };
 const p=world.plots[0],id=String(p.userData.id);
 const move=d=>{camera.position.copy(p.position);camera.position.z+=d;camera.lookAt(p.position);draw()};
 move(18);
 const root=system.visualByPlot.get(id);
 assert(root.userData.batched&&!root.userData.atlasFar);
 const versions=()=>[...field.layers.map(l=>l.mesh),...fx.engine.bank.values()].map(m=>m.instanceMatrix.version);
 const ver=versions(),breeze=field.wind.force.value;
 field.wind.set(-1,0);draw('storm');assert(field.wind.force.value>breeze);assert.deepEqual(versions(),ver);
 move(25);assert(root.userData.atlasFar);move(23);assert(root.userData.atlasFar);move(20);assert(!root.userData.atlasFar);
 move(290);assert(!fx.count&&field.cells.every(c=>!c.level));assert.equal(original,snapshot());
 move(14);camera.rotateY(Math.PI);draw();assert(!root.visible&&!root.userData.atlasFar);
 camera.lookAt(p.position);
 for(const type of types)for(const phase of [1,2,3,4]){
  system.mergePlot({...garden[0],seedType:type,status:'growing',growMs:100000,plantedAt:Date.now()-(phase*25000-12000)});
  draw();const m=fx.engine.bank.get(type+':'+phase);
  assert(m?.count>0,type+phase);
  for(const a of Object.values(m.geometry.attributes))assert(a.array.every(Number.isFinite));
  assert(m.instanceColor.count>=m.count&&m.instanceMatrix.count>=m.count);
 }
 for(const status of ['fruit_cooldown','withered']){
  system.mergePlot({...garden[0],seedType:'grape',status});draw();
  const m=system.visualByPlot.get(id);assert(m.visible&&m.userData.fruitHidden);
 }
 system.syncGarden(garden.map(x=>({...x,seedType:"corn"})));camera.position.set(0,65,10);camera.lookAt(0,0,10);camera.fov=90;camera.updateProjectionMatrix();q.mode="ultra";draw();assert(fx.count===64);
 camera.position.set(0,17,10);camera.lookAt(0,0,10);camera.fov=125;camera.updateProjectionMatrix();draw();
 const corn=fx.engine.bank.get("corn:4");console.log("Single crop instances and tint capacity",corn.count,corn.instanceColor.count);assert(corn.count>8&&corn.instanceColor.count>=corn.count);
 system.mergePlot({...garden[0],status:"withered"});draw();
 const {CropFeedback}=await import('../client/src/vegetation/CropFeedback.js');
 document.body={append(){}};document.createElement=()=>({style:{},remove(){}});
 player.instance.position.copy(p.position);
 const ui=new CropFeedback({plantingSystem:system,sceneManager:{instance:scene}});
 const save=snapshot();
 ui.diff('water',[{id,wateredAt:0}],[{id,wateredAt:200}]);ui.update(.03);
 assert.equal(ui.fx.geometry.drawRange.count,12);assert(ui.label.textContent.includes('Héo'));
 ui.burst(id,'harvest');ui.update(.02);assert.equal(ui.fx.geometry.drawRange.count,24);
 for(let i=0;i<90;i++)ui.update(.02);
 assert(!ui.fx.visible);assert.equal(save,snapshot());ui.dispose();
 fx.set(false);draw();assert([...system.visualByPlot.values()].every(m=>m.visible));
 fx.dispose();field.dispose();assert(!fx.engine.bank.size&&!field.layers.length);
 console.log('PASS 32 crop templates, gust and static buffers, LOD hysteresis, frustum/distance, cooldown, wither, feedback, immutable states, disposal');
}
