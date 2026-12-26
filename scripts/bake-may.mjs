// Offline asset authoring, never imported at game runtime. Run from project root.
import * as T from '../client/vendor/three.module.min.js';
import fs from 'node:fs';
const dest='client/public/assets/may/';
const {sin,cos,PI}=Math, v=(...x)=>new T.Vector3(...x);
let seed=71,low,layers;
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
function mesh(g,c,x,y,z,w,h,d,rx=0,ry=0,rz=0,kind='surface'){
 const m=new T.Matrix4().compose(v(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,'YXZ')),v(w,h,d));
 const color=new T.Color(c),a=layers[kind]??={p:[],n:[],uv:[],rgb:[],idx:[]};
 const base=a.p.length/3,normal=new T.Matrix3().getNormalMatrix(m),p=v(),n=v();
 for(let i=0;i<g.attributes.position.count;i++){
  p.fromBufferAttribute(g.attributes.position,i).applyMatrix4(m);n.fromBufferAttribute(g.attributes.normal,i).applyMatrix3(normal).normalize();
  a.p.push(...p);a.n.push(...n.toArray().map(k=>Math.round(k*127)));
  a.uv.push(...['getX','getY'].map(f=>Math.round(T.MathUtils.clamp(g.attributes.uv[f](i),0,1)*65535)));
  let light=kind==='surface'?(.86+.14*n.y)*(.74+.26*Math.min(1,Math.max(0,p.y)*1.6))*(.95+.05*sin(5*p.x+p.z*2+p.y)):1;
  a.rgb.push(...color.toArray().map(k=>Math.round(255*k*light)),255)
 }
 for(let i=0;i<(g.index?.count??g.attributes.position.count);i++)a.idx.push(base+(g.index?.getX(i)??i));
}
const cube=new T.BoxGeometry(),stone=new T.DodecahedronGeometry(1),bud=new T.IcosahedronGeometry(1),orb=new T.SphereGeometry(1,10,7);
function beam(c,a,b,r,t=r,s=7){
 const A=v(...a),B=v(...b),d=B.clone().sub(A),mid=A.lerp(B,.5);
 const e=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(v(0,1,0),d.clone().normalize()),'YXZ');
 mesh(new T.CylinderGeometry(t,r,d.length(),s),c,...mid,1,1,1,e.x,e.y,e.z)
}
const puff=new T.SphereGeometry(1,6,4);const cedar=0xae4c2e,ink=0x472136,honey=0xffbf5b,jade=0x20736b,leaf=0x378760;
function arbor(){
 for(let s of [-1,1]){
  let x=s*2.05;
  for(let [y,r,h,c] of [[.3,.47,.48,0x727a83],[.62,.38,.16,0xb6aea2],[2.45,.23,3.65,cedar],[.9,.27,.14,ink],[3.75,.28,.2,ink],[4.1,.39,.27,cedar],[4.29,.48,.14,honey]]){
   beam(c,[x,y-h/2,0],[x,y+h/2,0],r,r,8);
  }
  beam(cedar,[x,3.35,0],[s*1.17,4.22,0],.13);
  beam(ink,[x,4.13,-1.2],[x,4.13,1.2],.12);
  for(let f of [-1,1]){
   const z=f*1.03;
   beam(ink,[x,3.35,z],[x,4.2,z],.028);
   mesh(orb,0xff8840,x,3.41,z,.31,.425,.31,0,0,0,'lamp');
   for(let y of [3,3.81])beam(ink,[x,y-.05,z],[x,y+.05,z],.19,.19,10);
   beam(honey,[x,2.74,z],[x,3,z],.058,.028);
   if(!low)for(let i=-2;i<=2;i++){
     const r=.312*Math.sqrt(1-(i*.124/.425)**2);
     mesh(new T.TorusGeometry(r,.009,3,14),0xce421a,x,3.41+i*.124,z,1,1,1,PI/2);
   }
  }
 }
 mesh(cube,ink,0,4.3,0,5.65,.3,.53);
 mesh(cube,cedar,0,4.56,0,5.95,.24,.68);
 const N=low?10:28;
 for(let i=-N/2;i<N/2;i++){
  let x=(i+.5)*6.5/N,k=x/3.25,y=5.54+.5*k**4;
  for(let s of [-1,1]){
   mesh(cube,[0x236074,0x2a7680,0x28596a,0x38858a][(i+32)%4],x,y-.4,.68*s,6.55/N,.14,1.71,s*.54,0,.47*k**3);
   if(!low){
    beam(0x509498,[x,y+.08,0],[x,y-.76,1.42*s],.063,.09,6);
    mesh(bud,honey,x,y-.77,1.43*s,.071,.072,.055);
   }
   mesh(cube,cedar,x,y-.91,1.28*s,6.64/N,.19,.17,0,0,.47*k**3);
  }
  mesh(cube,ink,x,y+.12,0,6.6/N,.19,.26,0,0,.47*k**3);
 }
 for(let s of [-1,1]){
  mesh(stone,honey,s*3.16,6.19,0,.16,.26,.16);
  for(let f of [-1,1]){
   mesh(cube,jade,0,4.22,f*.4,.79,.79,.12,0,0,PI/4);
   for(let i=0;i<6;i++)mesh(bud,honey,.2*sin(i*PI/3),4.22+.2*cos(i*PI/3),f*.47,.09,.15,.048,0,0,-i*PI/3);
  }
 }
}
function chicks(){
 for(let [x,z,k] of [[1.31,-4.54,.87],[1.17,-3.73,.55],[-1.33,3.49,.78]]){
  function bit(c,a,b,d,w,h,t,r=0){mesh(low?bud:orb,c,x+a*k,.13+b*k,z+d*k,w*k,h*k,t*k,0,0,r)}
  bit(0xffd86a,0,.43,.1,.31,.29,.39);
  bit(0xffe299,0,.69,-.135,.31,.307,.309);
  bit(0xff9d17,0,.65,-.429,.103,.067,.12);
  bit(0xef5441,0,.978,-.116,.081,.115,.162);
  for(let f of [-1,1]){
   bit(0x332130,.14*f,.73,-.397,.038,.05,.045);
   bit(0xffb537,.27*f,.45,.11,.081,.171,.256);
   bit(0xee7a21,.109*f,.099,.016,.078,.107,.142);
  }
 }
}
function border(){
 for(let i=-6;i<7;i++)for(let j=-1;j<=1;j++){
  let x=j*1.12+.08*sin(i*13+j),z=i*.96;
  const g=new T.CylinderGeometry(1,1.06,1,7);g.rotateY(.35);
  mesh(g,[0xc2aa88,0xedd2a4,0xd0ad90,0xe1c59e][(i+8+j)%4],x,.092,z,.59,.07,.503,0,rand()*.6);
 }
 for(let s of [-1,1]){
  for(let j=0;j<(low?19:52);j++){
   let x=s*(1.98+rand()*.92),z=rand()*12-6,r=.22+rand()*.32;
   mesh(low?bud:stone,[0x4c9759,0x8ec749,0x177966,0x66aa45][j%4],x,.1,z,r,r*.85,r*1.18,0,j);
   if(!low){
    mesh(bud,0xa99275,s*(1.79+rand()*.19),.08,z,.15,.1,.26,rand(),j);
    for(let i=0;i<3;i++){
     const q=rand()*6.28;
     mesh(bud,[0xffb01d,0xff6160,0xffdf8b,0xff96b0][j%4],x+.23*cos(q),r*.84+.132,z+.23*sin(q),.1,.084,.11,.25,j);
    }
   }
  }
 }
}
function blossom(){
 for(const s of [-1,1]){
  let x=3.05*s,z=3.8;
  beam(ink,[x,0,z],[x+.29*s,1.9,z+.38],.38,.24);
  for(let i=0;i<7;i++){
   let q=i*2.4,t=i===6?0:1.37,b=x+cos(q)*t,h=3.5+i*.33,k=z+sin(q)*t;
   beam(0x673e3c,[x+.29*s,1.65,z+.38],[b,h,k],.17,.066);
   let c=[0xed6486,0xe081a0,0xff9098,0xffadac,0xffced0,0xffa7bf,0xffc4cc][i];
   mesh(low?stone:orb,c,b,h,k,1.35,.95,1.39,q,q);
   if(!low)for(let j=0;j<32;j++){
    let a=j*2.4,u=rand()*2-1,r=Math.sqrt(1-u*u);
    mesh(puff,j%3===0?0xffdbd3:c,b+1.24*cos(a)*r,h+.8*u,k+1.19*sin(a)*r,.46,.33,.4,j,a);
   }
  }
  // Wisteria trailing along the eaves.
  for(let j=0;j<(low?5:15);j++){
   let b=s*(.85+rand()*2.45),h=4.69+.44*(b/3.2)**4,z=1.42*(j%2?1:-1);
   mesh(bud,leaf,b,h,z,.54,.21,.26,0,j);
   let n=3+Math.floor(rand()*6);
   for(let i=0;i<n;i++){
    let r=.172*(1-i/(n+1));
    mesh(bud,[0x8961c8,0xc3a1ff,0xf4caff][Math.floor(i/n*3)],b+.06*sin(i*3),h-.14*i-.11,z+.075*cos(i),r,.17,r);
   }
  }
 }
}
function glb(file){
 const doc={asset:{version:'2.0',generator:'BloomGarden • May'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[]};
 let bytes=[],offset=0;
 function add(arr,Type,componentType,type,n,normalized=false){
  const buf=Buffer.from(new Type(arr).buffer),pad=(4-buf.length%4)%4;
  let a={bufferView:doc.bufferViews.length,type,componentType,count:arr.length/n,normalized};
  if(Type===Float32Array){
   a.min=[Infinity,Infinity,Infinity];a.max=a.min.map(()=>-Infinity);
   new Type(arr).forEach((x,i)=>{a.min[i%3]=Math.min(a.min[i%3],x);a.max[i%3]=Math.max(a.max[i%3],x)})
  }
  doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:buf.length});offset+=buf.length+pad;bytes.push(buf,Buffer.alloc(pad));
  return doc.accessors.push(a)-1
 }
 for(const [name,a] of Object.entries(layers)){
  let i=doc.nodes.length;doc.scenes[0].nodes.push(i);doc.nodes.push({name,mesh:i});
  doc.materials.push({name,pbrMetallicRoughness:{metallicFactor:.015,roughnessFactor:.88}});
  doc.meshes.push({primitives:[{material:i,attributes:{POSITION:add(a.p,Float32Array,5126,'VEC3',3),NORMAL:add(a.n.map(n=>n/127),Float32Array,5126,'VEC3',3),TEXCOORD_0:add(a.uv,Uint16Array,5123,'VEC2',2,true),COLOR_0:add(a.rgb,Uint8Array,5121,'VEC4',4,true)},indices:add(a.idx,a.p.length>196605?Uint32Array:Uint16Array,a.p.length>196605?5125:5123,'SCALAR',1)}]});
 }
 doc.buffers.push({byteLength:offset});
 let js=Buffer.from(JSON.stringify(doc));js=Buffer.concat([js,Buffer.alloc((4-js.length%4)%4,32)]);
 const ints=(...x)=>Buffer.from(new Uint32Array(x).buffer);
 fs.writeFileSync(dest+file+'.glb',Buffer.concat([ints(0x46546c67,2,28+js.length+offset,js.length,0x4e4f534a),js,ints(offset,0x004e4942),...bytes]));
}
for(low of [false,true]){layers={};seed=71;arbor();border();blossom();chicks();glb(low?'may-far':'may')}
// Sprout outfit: meshes authored in the local pivot frames of PlayerAnimator.
layers={};low=false;
let part='headPivot';
const round=(c,x,y,z,w,h,d,t=0)=>mesh(orb,c,x,y,z,w,h,d,0,0,t,part);
const tube=(c,x,y,z,r1,r2,h)=>mesh(new T.CylinderGeometry(r1,r2,h,16),c,x,y,z,1,1,1,0,0,0,part);
const brown=0x512d2d,mint=0x20816e,red=0xda4530,peach=0xffbe88,milk=0xffefc9,boot=0x723626;
round(peach,0,0,.04,.695,.628,.624);
round(brown,0,.22,-.13,.75,.654,.65);
for(let side of [-1,1]){
 round(peach,side*.67,-.04,0,.133,.159,.129);
 round(0x332132,side*.238,-.01,.645,.062,.093,.034);
 round(0xffffff,side*.228,.019,.678,.02,.02,.01);
 round(0xff886f,side*.377,-.135,.569,.101,.05,.05);
 round(brown,side*.575,.207,.33,.146,.32,.16,side*.26)
}
round(brown,0,-.205,.633,.076,.023,.018);
for(let j=-2;j<=2;j++)round(brown,j*.185,.423-.04*Math.abs(j),.49-.026*j*j,.215,.173,.141,.4);
round(0xfbd372,0,.57,0,1.06,.11,.995);
tube(0xffcd6a,0,.79,0,.55,.78,.394);
tube(red,0,.705,0,.741,.789,.122);
round(leaf,.09,1.112,0,.108,.2,.053,-.77);
round(0x99ce4c,-.129,1.08,0,.083,.185,.065,1.03);
for(let j=0;j<5;j++)round(milk,.49+.094*sin(j*1.257),.73+.092*cos(j*1.257),.617,.073,.067,.047);
round(0xff9416,.49,.73,.659,.067,.063,.055);
part='body';
round(milk,0,1.708,0,.669,.596,.466);
round(mint,0,1.356,0,.69,.574,.49);
round(red,0,2.121,0,.612,.143,.492);
round(red,.33,1.955,.385,.107,.278,.068,.4);
for(let s of [-1,1]){
 round(mint,s*.342,1.843,.342,.104,.338,.084,s*-.18);
 round(honey,s*.312,1.725,.431,.059,.061,.028);
}
round(0xaf5733,0,1.56,-.434,.51,.488,.235);
round(0xf1a947,0,1.711,-.534,.493,.215,.212);
round(honey,0,1.604,-.736,.074,.074,.029);
for(let p of ['left','right']){
 part=p+'ArmPivot';
 round(milk,0,-.34,0,.25,.427,.254);
 tube(mint,0,-.65,0,.237,.243,.14);
 round(0xc96a31,0,-.848,.038,.241,.249,.231);
 round(honey,p==='left'?.139:-.139,-.808,.174,.099,.128,.09);
 part=p+'LegPivot';
 tube(mint,0,-.155,0,.268,.226,.62);
 tube(boot,0,-.487,0,.241,.222,.317);
 tube(0xac522f,0,-.377,0,.264,.262,.112);
 round(boot,0,-.59,.101,.257,.194,.371);
}
glb('sprout');
