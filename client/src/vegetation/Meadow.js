import * as T from 'three';
import {Wind} from './Wind.js';
import {mapConfig} from '../data/mapConfig.js';

function meadowGeometry(flowers=false){
 const pos=[],rgb=[],index=[];
 function vert(x,y,z,r,g,b){pos.push(x,y,z);rgb.push(r,g,b)}
 for(let i=0;i<(flowers?2:7);i++){
  const a=i*2.4,c=Math.cos(a),s=Math.sin(a),x=c*i*.079,z=s*i*.079;
  const h=flowers?.92-.24*i:.57+.42*Math.cos(i*4)**2;
  const w=flowers?.026:.084,n=pos.length/3;
  vert(x-w*s,0,z+w*c,.16,.28,.092);vert(x+w*s,0,z-w*c,.16,.28,.092);
  vert(x+.11*c-.57*w*s,.56*h,z+.11*s+.57*w*c,.7,.83,.42);
  vert(x+.11*c+.57*w*s,.56*h,z+.11*s-.57*w*c,.7,.83,.42);
  vert(x+.29*c,h,z+.29*s,1.18,1.13,.78);
  index.push(n,n+1,n+2,n+1,n+3,n+2,n+2,n+3,n+4);
  if(flowers){
   for(let j=0;j<5;j++){
    const p=j*1.257,b=pos.length/3;
    for(const [ang,r,y] of [[p,0,0],[p-.55,.093,.042],[p,.153,.051],[p+.55,.093,.042]])
     vert(x+.29*c+r*Math.cos(ang),h+y,z+.29*s+r*Math.sin(ang),1,r?1:.53,r?1:.1);
    index.push(b,b+1,b+2,b,b+2,b+3)
   }
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.setIndex(index);g.computeVertexNormals();return g
}

// Compact only on a change to a cell's visibility/level, never on a gust.
// Each layer submits one draw, using a precomputed contiguous span per cell.
class Layer {
 constructor(scene,wind,name,geom,cap){
  this.name=name;
  const blades=name==='grass'||name==='flower';
  const mat=new T.MeshLambertMaterial({side:blades?T.DoubleSide:T.FrontSide,vertexColors:blades});
  const m=this.mesh=new T.InstancedMesh(geom,wind.bind(mat,name),cap);
  m.name=name==='leaf'?'forest-canopy':'meadow-'+name;
  m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(cap*3),3);
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.instanceColor.setUsage(T.DynamicDrawUsage);
  m.frustumCulled=false;m.matrixAutoUpdate=false;m.count=0;m.visible=false;scene.add(m)
 }
 upload(cells){
  const m=this.mesh;let n=0;
  for(const c of cells){
   const pack=c[this.name];if(!pack||!c.level)continue;
   const count=pack.counts[c.level];if(!count)continue;
   m.instanceMatrix.array.set(pack.a.subarray(0,count*16),n*16);
   m.instanceColor.array.set(pack.b.subarray(0,count*3),n*3);n+=count
  }
  m.count=n;m.visible=n>0;
  if(n)for(const attr of [m.instanceMatrix,m.instanceColor]){
   attr.clearUpdateRanges();attr.addUpdateRange(0,n*attr.itemSize);attr.needsUpdate=true
  }
 }
 dispose(){const m=this.mesh;m.removeFromParent();m.dispose();m.geometry.dispose();m.material.dispose()}
}
const grid=mapConfig.plotGrid;
function field(x,z){
 if(Math.abs(x)<3.03||Math.abs(z-10)<3.02||Math.abs(Math.abs(x)-36)<2.9&&z< -10)return false;
 if((x-50)**2+(z-47)**2<96||Math.abs(x)>30&&Math.abs(x)<43&&Math.abs(z+36)<6)return false;
 return !(grid.xPositions.some(v=>Math.abs(v-x)<3.08)&&grid.zPositions.some(v=>Math.abs(v-z)<3.08))
}
const levels={grass:[0,0,.14,1],flower:[0,0,.38,1],bush:[0,.15,.58,1],fruit:[0,0,.28,1],
 leaf:[0,1,1,1],bark:[0,1,1,1],pine:[0,1,1,1]};
export class Meadow {
 constructor(scene){
  this.wind=new Wind();this.cells=[];this.layers=[];
  this.fr=new T.Frustum();this.clip=new T.Matrix4();this.last=new T.Matrix4();
  const o=new T.Object3D(),color=new T.Color(),capacity={};
  let seed=3347;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  for(let i=-4;i<4;i++)for(let j=-4;j<4;j++){
   const x=i*16,z=j*16,cell={box:new T.Box3(new T.Vector3(x-4,-1,z-4),new T.Vector3(x+20,16,z+20)),level:0};
   this.cells.push(cell);
   const put=(name,X,Y,Z,w,h,d,hex,rot=0,tilt=0)=>{
    const p=cell[name]??={a:[],b:[]};
    o.position.set(X,Y,Z);o.rotation.set(0,rot,tilt,'YXZ');o.scale.set(w,h,d);o.updateMatrix();
    o.matrix.toArray(p.a,p.a.length);color.setHex(hex).toArray(p.b,p.b.length)
   };
   for(let k=0;k<370;k++){
    const X=x+rand()*16,Z=z+rand()*16;
    if(!field(X,Z))continue;
    const group=.5+.25*Math.sin(X*.71+Z*.37)+.25*Math.sin(Z*1.51);
    const f=.32+rand()*.46,H=(.19+.48*group)*(.58+.64*rand());
    put('grass',X,0,Z,f,H,f,[0x76b338,0x91c946,0x9bc34e,0x56a438][Math.floor(group*3.99)],rand()*6);
    if(rand()<.051)put('flower',X,.01,Z,.78,H+.22,.78,[0xffcb36,0xff928c,0xfff2cb,0xb6a0ff][k%4],6*rand());
   }
   for(let k=0;k<9;k++){
    const X=x+16*rand(),Z=z+16*rand();
    if(!field(X,Z)||Math.max(Math.abs(X),Math.abs(Z))<40&&k>1)continue;
    for(let l=0;l<4;l++){
     const r=.32+rand()*.48;
     put('bush',X+.48*Math.sin(l*1.6),r*.45,Z+.48*Math.cos(l*1.6),r,r*.87,r,[0x287452,0x50994a,0x65a94b,0x91bc49][l],l)
    }
    for(let l=0;l<7;l++)put('fruit',X+.67*Math.sin(l),.57+rand()*.24,Z+.67*Math.cos(l),.094,.108,.094,l%2?0xff5e36:0xffac30)
   }
   for(let k=0;k<6;k++){
    const X=x+16*rand(),Z=z+16*rand();
    if(Math.max(Math.abs(X),Math.abs(Z))<55||Math.abs(X)<4||Math.abs(Z-10)<4||(X-50)**2+(Z-47)**2<106)continue;
    const pine=k%2===1,h=6+rand()*6;
    put('bark',X,.35*h,Z,.047*h,.7*h,.047*h,0x805335);
    for(let t=0;t<4;t++){
     const a=t*2.4+k;
     if(pine){
      const r=h*(.245-.041*t);
      put('pine',X,h*(.45+t*.156),Z,r,.38*h,r,[0x124f48,0x1b6650,0x348058,0x488d5c][t],a)
     }else{
      const top=t===3,D=top?0:.14*h;
      put('leaf',X+D*Math.cos(a),h*(top?.88:.68),Z+D*Math.sin(a),h*.205,h*.165,h*.205,[0x267246,0x458d42,0x609a3c,0x92bc43][t],a);
      if(!top)put('bark',X+.46*D*Math.cos(a),h*.56,Z+.46*D*Math.sin(a),.2,h*.29,.2,0x774433,-a,-.52)
     }
    }
   }
   for(const [name,frac] of Object.entries(levels)){
    const p=cell[name];if(!p)continue;
    p.a=new Float32Array(p.a);p.b=new Float32Array(p.b);
    p.counts=frac.map(f=>Math.ceil(p.b.length/3*f));capacity[name]=(capacity[name]||0)+p.counts[3]
   }
  }
  const geometries={grass:meadowGeometry(),flower:meadowGeometry(true),bark:new T.CylinderGeometry(.57,1,1,7),
   pine:new T.ConeGeometry(1,1,10),leaf:new T.IcosahedronGeometry(1,1),bush:new T.IcosahedronGeometry(1,0),fruit:new T.IcosahedronGeometry(1,0)};
  for(const [name,g] of Object.entries(geometries))this.layers.push(new Layer(scene,this.wind,name,g,capacity[name]));
 }
 update(camera,q,time,weather,enabled=true){
  this.wind.update(time,weather,enabled);
  camera.updateMatrixWorld();this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const tier=q.mode==='auto'?(q.lowPower?'low':'medium'):q.mode;
  if(this.tier===tier&&this.last.equals(this.clip))return;
  this.tier=tier;this.last.copy(this.clip);this.fr.setFromProjectionMatrix(this.clip);
  const ranges=({low:[11,24,80],medium:[17,34,98],high:[17,37,109],ultra:[31,55,120]})[tier]||[17,34,98];
  let changed=false;
  for(const c of this.cells){
   const d=c.box.distanceToPoint(camera.position),prev=c.lod||0;
   const lod=d<ranges[0]+(prev===3?3:0)?3:d<ranges[1]+(prev>=2?4:0)?2:d<ranges[2]+(prev?5:0)?1:0;
   c.lod=lod;
   const next=lod&&this.fr.intersectsBox(c.box)?lod:0;
   if(next!==c.level){changed=true;c.level=next}
  }
  if(changed)for(const layer of this.layers)layer.upload(this.cells);
 }
 dispose(){for(const l of this.layers)l.dispose();this.cells.length=this.layers.length=0}
}
