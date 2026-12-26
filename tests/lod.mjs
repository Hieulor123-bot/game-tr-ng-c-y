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
 const fr=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 function stats(){
  let meshes=0,triangles=0;scene.updateMatrixWorld(true);
  scene.traverseVisible(o=>{if(!o.isMesh||o.frustumCulled&&!fr.intersectsObject(o))return;
   meshes++;triangles+=Math.min(o.geometry.drawRange.count,o.geometry.index?.count??o.geometry.attributes.position.count)*(o.isInstancedMesh?o.count:1)/3});
  return {meshes,triangles,far:fx.count};
 }
 const before=stats();
 for(const mode of ['low','auto','medium','high','ultra']){
  fx.update(system,camera,{mode,lowPower:true},1);const after=stats();
  console.log(mode,{before,after});assert(after.meshes<before.meshes&&after.triangles<before.triangles);
  assert(fx.pos.array.every(Number.isFinite));assert(fx.uv.array.every(x=>x>=0&&x<=1));
 }
 fx.set(false);fx.update(system,camera,{mode:'auto'},1);assert.deepEqual(stats(),before);
 fx.set(true);fx.update(system,camera,{mode:'low'},1);
 const [id,old]=[...system.visualByPlot].find(([,m])=>m.userData.atlasFar);
 const when=fx.next-99;
 const item=garden.find(x=>String(x.id)===id);
 system.mergePlot({...item,seedType:item.seedType==='corn'?'tomato':'corn'});
 fx.update(system,camera,{mode:'low'},1,when);
 const replaced=system.visualByPlot.get(id);
 assert.notEqual(replaced,old);assert(!replaced.visible);
 const child=replaced.children[0],prior=child.updateMatrixWorld;
 let calls=0;
 child.updateMatrixWorld=function(force){calls++;return prior.call(this,force)};
 scene.updateMatrixWorld(true);assert.equal(calls,0);
 camera.zoom=10;fx.update(system,camera,{mode:'low'},1,when+1);
 scene.updateMatrixWorld();assert(replaced.visible&&calls>0);
 assert(child.matrixWorld.elements.every(Number.isFinite));
 delete child.updateMatrixWorld;
 camera.zoom=1;
 console.log('PASS same-size replacement, hidden subtree, zoom and restore');
 const p=world.plots[0];camera.position.copy(p.position);fx.update(system,camera,{mode:'low'},1);
 assert(system.visualByPlot.get(p.userData.id).visible);
 system.syncGarden([]);fx.update(system,camera,{mode:'low'},1);assert(!fx.mesh.visible);
 fx.dispose();console.log('PASS distance, UV, switch, approach, clear');
}
