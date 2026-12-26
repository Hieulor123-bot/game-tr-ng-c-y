import * as T from 'three';

// Flatten the immutable botanical template, NOT the plot transform or save state.
function bake(root){
 const xyz=[],normals=[],colors=[],flex=[],indices=[];
 const v=new T.Vector3(),n=new T.Matrix3(),im=new T.Matrix4(),mat=new T.Matrix4(),tint=new T.Color();
 function visit(o,parent){
  o.updateMatrix();
  const local=new T.Matrix4().multiplyMatrices(parent,o.matrix);
  if(o.isMesh){
   const {position,normal}=o.geometry.attributes,index=o.geometry.index;
   const flutter=/leaf|leav|blade|foliage/i.test(o.name)?.32:/fruit|berr/i.test(o.name)?.06:.025;
   for(let k=0;k<(o.isInstancedMesh?o.count:1);k++){
    mat.copy(local);tint.set(0xffffff);
    if(o.isInstancedMesh){
     o.getMatrixAt(k,im);mat.multiply(im);
     if(o.instanceColor)o.getColorAt(k,tint);
    }
    tint.multiply(o.material.color);n.getNormalMatrix(mat);
    const base=xyz.length/3;
    for(let i=0;i<position.count;i++){
     v.fromBufferAttribute(position,i).applyMatrix4(mat);
     xyz.push(v.x,v.y,v.z);flex.push(.044*Math.max(0,v.y-(root.userData.groundMinY||0)),flutter);
     v.fromBufferAttribute(normal,i).applyNormalMatrix(n);
     normals.push(v.x,v.y,v.z);colors.push(tint.r,tint.g,tint.b);
    }
    for(let i=0;i<(index?.count??position.count);i++)indices.push(base+(index?index.getX(i):i));
   }
  }
  for(const c of o.children)visit(c,local);
 }
 for(const c of root.children)visit(c,new T.Matrix4());
 const g=new T.BufferGeometry();
 for(const [name,array] of Object.entries({position:xyz,normal:normals,color:colors,flex}))
  g.setAttribute(name,new T.Float32BufferAttribute(array,name==='flex'?2:3));
 g.setIndex(indices);return g;
}
export class CropVisualEngine{
 constructor(scene,wind){
  this.scene=scene;this.bank=new Map();this.obj=new T.Object3D();this.tint=new T.Color();
  this.material=wind.bind(new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}),'crop');
 }
 begin(){
  for(const m of this.bank.values())m.count=0;
 }
 put(root,p,id){
  const key=root.userData.cropType+':'+root.userData.currentPhase;
  let m=this.bank.get(key);
  if(!m||m.count===m.instanceMatrix.count){
   const old=m;
   m=new T.InstancedMesh(old?.geometry??bake(root),this.material,old?old.count*2:8);
   m.name=key;m.frustumCulled=false;m.count=old?.count??0;m.receiveShadow=true;m.castShadow=true;
   if(old){
    m.instanceMatrix.array.set(old.instanceMatrix.array);
    m.setColorAt(0,this.tint);m.instanceColor.array.set(old.instanceColor.array);
    old.removeFromParent();old.dispose();
   }
   this.bank.set(key,m);this.scene.add(m);m.keys=[];
  }
  const i=m.count++,tag=id+'|'+root.scale.x+'|'+root.uuid;
  if(m.keys[i]===tag)return;
  m.keys[i]=tag;m.dirty=true;
  let h=1779033703;
  for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),3432918353);
  h=Math.imul(h^(h>>>16),2246822507);
  const a=(h&255)/255,b=((h>>>8)&255)/255,c=((h>>>16)&255)/255,obj=this.obj;
  obj.scale.set(.93+.06*a,.92+.08*b,.93+.06*c).multiply(root.scale);
  obj.rotation.y=(c-.5)*.11;
  obj.position.copy(p.position).add(root.parent.position).add(root.position);
  obj.position.y+=(root.scale.y-obj.scale.y)*(root.userData.groundMinY||0);
  obj.updateMatrix();m.setMatrixAt(i,obj.matrix);
  m.setColorAt(i,this.tint.setRGB(.88+.2*b,.93+.09*a,.84+.2*c));
 }
 end(){
  for(const m of this.bank.values()){
   m.visible=m.count>0;
   if(m.dirty){m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;m.dirty=false}
  }
 }
 dispose(){
  for(const m of this.bank.values()){m.removeFromParent();m.dispose();m.geometry.dispose()}
  this.bank.clear();this.material.dispose();
 }
}
