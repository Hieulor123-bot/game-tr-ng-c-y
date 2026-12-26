import * as T from 'three';
const palettes=[0xffa9c9,0xffcc48,0xe97b36,0x8fd4ff];
const ground=[0xd5ffab,0xffffce,0xffca79,0xdcfaff];
export class Seasons {
 constructor(scene,world,cache){
  this.scene=scene;
  this.land=scene.getObjectByName('farm-ground').material;
  this.original=this.land.color.clone();
  this.canopyMat=scene.getObjectByName('forest-canopy')?.material;
  this.trim=cache.materials.get('farm-raised-bed-border-mat-v6');
  this.base=this.trim.color.clone();
  this.group=new T.Group();this.group.position.set(-3,0,10);scene.add(this.group);
  const box=(parent,w,h,d,x,y,z,color)=>{
   const shape=cache.getGeometry('coop-box',()=>new T.BoxGeometry());
   const mat=cache.getMaterial('coop-'+color,{color,roughness:.85});
   const m=new T.Mesh(shape,mat);m.position.set(x,y,z);m.scale.set(w,h,d);m.castShadow=true;parent.add(m);return m;
  };
  box(this.group,2,1.5,1.6,0,.75,0,0xcd6139);
  box(this.group,.7,1,.08,0,.5,.82,0x492d29);
  for(const s of [-1,1]){
   box(this.group,1.52,.15,2.1,s*.63,1.79,0,0x295957).rotation.z=-s*.48;
   box(this.group,.13,1.5,.12,s*.92,.75,.82,0xffebba);
  }
  this.hen=new T.Group();this.hen.position.set(.45,.37,1.5);this.group.add(this.hen);
  box(this.hen,.55,.51,.72,0,0,0,0xfff6d7);
  box(this.hen,.38,.39,.38,0,.31,.23,0xfff6d7);
  box(this.hen,.1,.11,.29,0,.56,.24,0xe64635);
  box(this.hen,.18,.1,.15,0,.27,.47,0xff9829);
  for(const s of [-1,1]){
   box(this.hen,.055,.065,.035,s*.12,.36,.43,0x241920);
   box(this.hen,.06,.15,.08,s*.14,-.29,0,0xff9829);
  }
  this.world=world;
  this.collider={type:'box',minX:-4,maxX:-2,minZ:9.2,maxZ:10.8};
  this.group.visible=false;
  this.canopy=new T.Group();scene.add(this.canopy);
  const glass=cache.getMaterial('glasshouse',{color:0x86dfd5,transparent:true,opacity:.18,depthWrite:false,side:T.DoubleSide});
  for(const {position:{x,z}} of world.plots.slice(0,8)){
    for(const sign of [-1,1]){
      const roof=box(this.canopy,3.5,.065,6,x+1.52*sign,5.8,z,0x96c5ab);
      roof.material=glass;roof.castShadow=false;roof.rotation.z=-sign*.4;
      for(const end of [-1,1])box(this.canopy,.09,5.2,.09,x+sign*3,2.6,z+3*end,0x295957);
    }
    box(this.canopy,.1,.1,6,x,6.45,z,0xffdfab);
  }
  const geo=new T.BufferGeometry();
  this.xyz=new T.BufferAttribute(new Float32Array(240*3),3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',this.xyz);
  this.particles=new T.Points(geo,new T.PointsMaterial({size:.09,transparent:true,opacity:.8,depthWrite:false}));
  this.particles.frustumCulled=false;scene.add(this.particles);
  this.time=0;this.burst=0;this.apply({});
 }
 apply(o={}){
  this.group.visible=!!o.coop;
  if(o.coop&&!this.world.colliders.includes(this.collider))this.world.colliders.push(this.collider);
  this.canopy.visible=!!o.greenhouse;
  this.trim.color.copy(this.base);
  if(o.style==='mint')this.trim.color.setHex(0x43b797);
  else if(palettes[o.style])this.trim.color.setHex(palettes[o.style]);
 }
 update(dt,position,now,enabled,quality){
  this.time+=dt;
  const season=Math.floor(now/604800000)%4;
  const rain=season!==3&&Math.floor(now/300000)%4===1;
  const storm=rain&&Math.floor(now/1000)%300>=100&&Math.floor(now/1000)%300<170;
  this.weather=storm?'storm':rain?'rain':season===3?'snow':'clear';
  if(this.season!==season){
   this.season=season;
   if(this.canopyMat)this.canopyMat.color.setHex([0xeaffae,0xffffff,0xff872b,0xb0dcff][season]);this.land.color.copy(this.original).lerp(new T.Color(ground[season]),season===3?.65:.32);
  }
  this.hen.rotation.y=Math.sin(this.time*.9)*.8;
  this.hen.position.y=.37+Math.abs(Math.sin(this.time*3))*.04;
  const fx=this.particles;
  fx.visible=enabled&&quality.mode!=='low';
  if(!fx.visible)return;
  this.burst=Math.max(0,this.burst-dt);
  const burst=this.burst>0, n=burst?44:quality.lowPower?56:240;
  fx.position.copy(position);fx.geometry.setDrawRange(0,n);
  fx.material.color.setHex(burst?this.reward:rain?0xa1dcff:palettes[season]);
  fx.material.size=burst?.14:rain?.053:season===1?.045:.093;
  const t=this.time;
  for(let i=0;i<n;i++){
   if(burst){
    const age=1-this.burst,r=age*(1+i%4*.45);
    this.xyz.setXYZ(i,r*Math.sin(i*2.4),1+age*(5+i%5*.5)-5*age*age,r*Math.cos(i*2.4));
   }else{
    const y=13-((i*1.618+t*(rain?(storm?16:10):season===1?.17:1.2))%13);
    this.xyz.setXYZ(i,(i*7.69)%27-13.5+(rain?y*(storm?.39:.16):Math.sin(i+t)),y,(i*3.23)%28-18);
   }
  }
  this.xyz.needsUpdate=true;
 }
 celebrate(type){this.reward=type==='water'?0x97ddff:type==='plant'?0x98ed66:0xffc547;this.burst=1}
 dispose(){this.particles.geometry.dispose();this.particles.material.dispose();this.particles.removeFromParent();this.group.removeFromParent();this.canopy.removeFromParent()}
}
