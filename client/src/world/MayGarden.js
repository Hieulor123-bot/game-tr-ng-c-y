import * as T from 'three';
import {AssetManager} from '../core/AssetManager.js';
const center=new T.Vector3(0,0,19);
export class MayGarden{
 constructor(scene,world,renderer){
  this.assets=new AssetManager(renderer);
  this.root=new T.Group();this.root.name='May · lantern walk';this.root.position.copy(center);
  scene.add(this.root);this.world=world;
  this.blocks=[-1,1].flatMap(s=>[{type:'circle',x:s*2.05,z:19,radius:.42},{type:'circle',x:3.05*s,z:22.8,radius:.31}]);
  this.owned=[];this.handles=[];this.clock={value:0};
  this.ready=this.initialize();
 }
 async initialize(){
  const ids=['distant','grain','surface','flowers'];
  const settled=await Promise.allSettled(ids.map(id=>this.assets.acquire(id)));
  const handles=settled.map(r=>r.value);
  if(this.dead||!handles[0]){
   handles.forEach(h=>h?.release());
   if(!this.dead)console.warn('May garden unavailable. Original farm retained.',settled[0].reason);
   return false
  }
  this.handles=handles.filter(Boolean);
  const [far,grain,surface,flowers]=handles.map(h=>h?.value);
  this.grain=grain;this.surface=surface;
  this.far=far.scene;
  this.root.add(this.far);
  // Use world coordinates so both paths meet without a seam.
  this.path=this.world.cache?.materials.get('path-dirt');
  if(this.path){
   this.priorShader=this.path.onBeforeCompile;
   this.path.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 mayRoad;\n'+shader.vertexShader.replace('#include <begin_vertex>',
     '#include <begin_vertex>\n mayRoad=(modelMatrix*vec4(position,1.)).xz;');
    shader.fragmentShader='varying vec2 mayRoad;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
     #include <color_fragment>
     vec2 cell=floor(mayRoad*vec2(4.,6.));
     float grain=fract(sin(dot(cell,vec2(31.75,17.411)))*974.22);
     float speck=fract(sin(dot(floor(mayRoad*42.),vec2(12.4,23.7)))*1728.1);
     float mask=1.-smoothstep(9.,15.,length(mayRoad-vec2(0.,17.)));
     float edge=min(abs(mayRoad.x),abs(mayRoad.y-10.));
     diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.93,.85,.75),vec3(.64,.68,.46),smoothstep(1.8,3.,edge))*(.89+.14*grain+.13*speck),mask);
    `)
   };
   this.path.needsUpdate=true;
  }
  this.world.colliders.push(...this.blocks);
  this.light=new T.PointLight(0xff9a49,0,9,1.4);this.light.position.set(0,3.25,-.3);this.root.add(this.light);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-2.05,3.41,1.03,-2.05,3.41,-1.03,2.05,3.41,1.03,2.05,3.41,-1.03],3));
  const m=new T.ShaderMaterial({
   uniforms:{glow:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:`void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    p.z+=.42;
    gl_Position=projectionMatrix*p;
    gl_PointSize=clamp(1160./max(.1,-p.z),2.,256.);
   }`,
   fragmentShader:`uniform float glow;
    void main(){vec2 v=gl_PointCoord-.5;float f=max(0.,1.-2.*length(v));
    if(f<=0.)discard;gl_FragColor=vec4(1.,.38,.09,glow*f*f*f);}`
  });
  this.halo=new T.Points(g,m);this.root.add(this.halo);this.owned.push(g,m);
  if(flowers)this.sprays(flowers);
  return true
 }
 async detail(){
  this.pending=true;
  try{
   const h=await this.assets.acquire('may');
   if(this.dead||!this.wantNear){h.release();return}
   this.near=h.value.scene;this.nearHandle=h;
   this.near.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;
    if(o.name!=='surface')return;
    if(this.surface){
     o.geometry.setAttribute('uv1',o.geometry.getAttribute('uv'));
     o.material.aoMap=this.surface;o.material.roughnessMap=this.surface
    }
    if(this.grain){o.material.normalMap=this.grain;o.material.normalScale.set(.26,.26)}
    o.material.needsUpdate=true;
   });
   this.root.add(this.near)
  }catch(err){this.retry=performance.now()+30000;if(!this.dead)console.warn('Using lightweight garden',err)}
  finally{this.pending=false}
 }
 sprays(map){
  const g=new T.BufferGeometry(),pos=[],uv=[],index=[];
  let seed=22;const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const {cols}=this.assets.manifest.flowers;
  for(let i=0;i<178;i++){
   const side=i%2?1:-1,x=side*(1.98+rand()*.89),z=rand()*12-6,h=.43+rand()*.62;
   const u=Math.floor(rand()*cols)/cols;
   for(let a of [rand(),rand()+1.57]){
    const dx=Math.cos(a)*h*.46,dz=Math.sin(a)*h*.46,n=pos.length/3;
    pos.push(x-dx,.12,z-dz,x+dx,.12,z+dz,x+dx,h,z+dz,x-dx,h,z-dz);
    uv.push(u+.002,0,u+1/cols-.002,0,u+1/cols-.002,1,u+.002,1);
    index.push(n,n+1,n+2,n,n+2,n+3);
   }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index);
  const m=new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.52});
  m.onBeforeCompile=shader=>{
   shader.uniforms.mayTime=this.clock;
   shader.vertexShader='uniform float mayTime;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.x += uv.y*.068*sin(mayTime*1.7+position.z*1.5);')
  };
  this.cards=new T.Mesh(g,m);this.owned.push(g,m);this.root.add(this.cards);
 }
 update(camera,time,daylight,quality){
  if(!this.far||this.dead)return;
  const d=camera.position.distanceTo(center)/camera.zoom;
  const threshold=({low:16,medium:26,high:34,ultra:40})[quality.mode]??(quality.lowPower?21:32);
  this.wantNear=d<threshold+(this.wantNear?4:0);
  if(this.wantNear&&!this.near&&!this.pending&&!(this.retry>performance.now()))this.detail();
  if(!this.wantNear&&this.near){this.near.removeFromParent();
   // Maps belong to other leases; don't let GLB eviction dispose shared textures.
   const m=this.near.getObjectByName('surface')?.material;
   if(m)m.normalMap=m.roughnessMap=m.aoMap=null;
   this.nearHandle.release();this.near=null;this.nearHandle=null}
  this.far.visible=!this.near;
  this.clock.value=time;
  const sun=daylight??1;
  if(this.cards){this.cards.visible=d<threshold+9;this.cards.material.color.setRGB(.13+.87*sun,.16+.84*sun,.32+.68*sun)}
  this.halo.visible=d<42&&sun<.94;
  this.halo.material.uniforms.glow.value=.79*(1-sun);
  this.light.intensity=(1-sun)*(18+.55*Math.sin(time*3))*Math.max(0,Math.min(1,(52-d)/12));
  const lamp=(this.near??this.far).getObjectByName('lamp');
  if(lamp){lamp.material.emissive.setHex(0xff6822);lamp.material.emissiveIntensity=.32+(1-sun)*2.1}
 }
 dispose(){
  this.dead=true;this.root.removeFromParent();
  if(this.path){this.path.onBeforeCompile=this.priorShader;this.path.needsUpdate=true}
  const surface=this.near?.getObjectByName('surface')?.material;
  if(surface)surface.normalMap=surface.roughnessMap=surface.aoMap=null;
  for(const b of this.blocks){const i=this.world.colliders.indexOf(b);if(i!==-1)this.world.colliders.splice(i,1)}
  for(const x of this.owned)x.dispose();
  this.nearHandle?.release();this.handles.forEach(h=>h.release());this.assets.dispose()
 }
}
