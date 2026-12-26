import {CropVisualEngine} from '../vegetation/CropVisualEngine.js';
import * as T from 'three';
import {dimensions,crops} from '../data/cropAtlas.js';

// One dynamic quad batch. Keep the actual plant attached so picking, timers
// and model replacement remain independent from the camera.
export class FarCrops {
 static dynamic=true;
 constructor(scene,texture){
  this.active=true;
  try{this.active=localStorage.farCrops!=='off'}catch{}
  this.ready=!!texture;
  this.texture=texture||new T.TextureLoader().load('/assets/foliage.png',()=>{this.ready=true},undefined,()=>{this.ready=false});
  this.texture.colorSpace=T.SRGBColorSpace;
  this.scene=scene;this.fr=new T.Frustum();this.clip=new T.Matrix4();this.bound=new T.Sphere(new T.Vector3(),4.8);
  this.reserve(64);
  this.mesh=new T.Mesh(this.geo,new T.MeshBasicMaterial({map:this.texture,alphaTest:.42,fog:true}));
  this.mesh.name='far-crop-atlas';this.mesh.frustumCulled=false;this.mesh.visible=false;
  scene.add(this.mesh);
  this.center=new T.Vector3();this.right=new T.Vector3();this.up=new T.Vector3();
  this.last=new T.Quaternion();this.eye=new T.Vector3(Infinity,0,0);
  this.next=0;this.count=0;
 }
 reserve(cap){
  this.geo?.dispose();this.capacity=cap;
  this.geo=new T.BufferGeometry();
  this.pos=new T.BufferAttribute(new Float32Array(cap*12),3).setUsage(T.DynamicDrawUsage);
  this.uv=new T.BufferAttribute(new Float32Array(cap*8),2).setUsage(T.DynamicDrawUsage);
  const idx=[];
  for(let i=0;i<4*cap;i+=4)idx.push(i,i+1,i+2,i,i+2,i+3);
  this.geo.setIndex(idx);this.geo.setAttribute('position',this.pos);this.geo.setAttribute('uv',this.uv);
  if(this.mesh)this.mesh.geometry=this.geo;
 }
 set(value){this.active=value;this.next=0;try{localStorage.farCrops=value?'on':'off'}catch{}}
 update(system,camera,q,light,now=performance.now()){
  const mesh=this.mesh;
  mesh.material.color.setScalar(.32+.68*(light??1));
  if(this.revision===system.visualRevision&&this.zoom===camera.zoom&&this.next>now&&this.eye.distanceToSquared(camera.position)<.002&&this.last.angleTo(camera.quaternion)<.001&&this.size===system.visualByPlot.size&&q.mode===this.mode)return;
  this.revision=system.visualRevision;this.zoom=camera.zoom;
  this.eye.copy(camera.position);this.last.copy(camera.quaternion);
  this.size=system.visualByPlot.size;this.mode=q.mode;this.next=now+100;
  if(this.size>this.capacity)this.reserve(T.MathUtils.ceilPowerOfTwo(this.size));
  const enabled=this.active&&system.vegetationWind;
  if(enabled&&!this.engine)this.engine=new CropVisualEngine(this.scene,enabled);
  this.engine?.begin();
  camera.updateMatrixWorld();
  this.fr.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const range=enabled?(({low:15,medium:19,high:24,ultra:34})[q.mode]??(q.lowPower?15:21)):({low:17,medium:25,high:34,ultra:43})[q.mode]??(q.lowPower?20:31);
  const right=this.right.set(1,0,0).applyQuaternion(camera.quaternion);
  const up=this.up.set(0,1,0).applyQuaternion(camera.quaternion);
  let n=0;
  for(const [id,m] of system.visualByPlot){
   const state=system.stateByPlot.get(id),p=system.plotById.get(id);
   const col=crops.indexOf(m.userData.cropType),row=m.userData.currentPhase-1;
   const limit=(range-(m.userData.atlasFar?3:0))*camera.zoom;
   let culled=false;
   if(enabled&&p){
    this.bound.center.copy(p.position);this.bound.center.y+=2.5;
    culled=!this.fr.intersectsSphere(this.bound)||camera.position.distanceToSquared(p.position)>120**2;
   }
   const far=!culled&&!!(this.ready&&this.active&&p&&n<this.capacity&&col>=0&&row>=0&&row<4&&
    ['growing','fruit_ready'].includes(state?.status)&&camera.position.distanceToSquared(p.position)>limit*limit);
   const batch=!!(enabled&&!culled&&!far&&p&&col>=0&&row>=0&&row<4&&m.userData.procedural&&!m.userData.fruitHidden&&
    ['growing','fruit_ready'].includes(state?.status));
   if(batch)this.engine.put(m,p,id);
   m.userData.batched=batch||culled;m.userData.atlasFar=far;
   const visible=!(batch||culled||far);
   if(visible&&!m.visible)m.matrixWorldNeedsUpdate=true;
   m.visible=visible;
   if(!far)continue;
   const [span,x,y,z]=dimensions[row*8+col],k=m.scale.x*span*.5;
   const center=this.center.set(x,y,z).multiplyScalar(m.scale.x).add(m.position).add(m.parent.position).add(p.position);
   for(let j=0;j<4;j++){
    const a=j===1||j===2?1:0,b=j>=2?1:0,i=n*4+j,r=(2*a-1)*k,s=(2*b-1)*k;
    this.pos.setXYZ(i,center.x+r*right.x+s*up.x,center.y+r*right.y+s*up.y,center.z+r*right.z+s*up.z);
    this.uv.setXY(i,(col+.01+a*.98)/8,(3-row+.01+b*.98)/4);
   }
   n++;
  }
  this.engine?.end();this.count=n;mesh.visible=n>0;this.geo.setDrawRange(0,n*6);
  if(n){this.pos.needsUpdate=true;this.uv.needsUpdate=true}
 }
 dispose(){this.engine?.dispose();this.mesh.removeFromParent();this.geo.dispose();this.mesh.material.dispose();this.texture.dispose()}
}
