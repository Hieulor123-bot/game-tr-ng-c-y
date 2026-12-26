import fs from 'node:fs';
export async function dump({scene,T,world,player,anim,builder,cache}){
 if(cache){
 const {Seasons}=await import(new URL('file://'+process.cwd()+'/client/src/environment/Seasons.js'))
 const seasons=new Seasons(scene,world,cache);seasons.apply({});seasons.update(.2,player.position,0,true,{})
 }
 player.instance.rotation.y=.25
 for(const p of world.plots){
 const m=p.getObjectByName('cropAnchor').children[0]
 const s=new T.Box3().setFromObject(m).getSize(new T.Vector3())
 m.scale.multiplyScalar(Math.min(4.2/s.x,4.2/s.z,5/s.y,2))
 }
 scene.updateMatrixWorld(true);
 const camera=new T.PerspectiveCamera(55,16/9,.1,180),fr=new T.Frustum()
 camera.position.set(0,9,24);camera.lookAt(0,1,5);camera.updateMatrixWorld()
 fr.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
 const a=[],v=new T.Vector3(),c=new T.Color(),im=new T.Matrix4(),mat=new T.Matrix4()
 scene.traverseVisible(o=>{
 if(!o.isMesh||(o.frustumCulled&&!fr.intersectsObject(o)))return;
 const g=o.geometry,pos=g.attributes.position,idx=g.index,material=Array.isArray(o.material)?o.material[0]:o.material
 if(!material.color||material.opacity<.25)return;
 for(let j=0;j<(o.isInstancedMesh?o.count:1);j++){
 mat.copy(o.matrixWorld);c.copy(material.color)
 if(o.isInstancedMesh){o.getMatrixAt(j,im);mat.multiply(im);if(o.instanceColor){const col=new T.Color();o.getColorAt(j,col);c.multiply(col)}}
 c.convertLinearToSRGB()
 if(o.name==='farm-ground')c.setRGB(.45,.69,.31)
 for(let i=0;i<(idx?idx.count:pos.count);i++){
 v.fromBufferAttribute(pos,idx?idx.getX(i):i).applyMatrix4(mat)
 a.push(v.x,v.y,v.z,c.r,c.g,c.b)
 }
 }
 })
 fs.writeFileSync('./bench.bin',Buffer.from(new Float32Array(a).buffer))
}
