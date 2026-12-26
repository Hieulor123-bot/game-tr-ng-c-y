import * as T from 'three';
const N=768;
export class CropFeedback{
 constructor(game){
  this.game=game;this.timer=0;this.head=0;
  this.label=document.createElement('div');this.label.hidden=true;
  this.label.className="plantInfo";
  this.label.style.cssText='position:fixed;left:50%;top:12%;transform:translateX(-50%);max-width:85vw;width:max-content;pointer-events:none;background:#102e26da;color:#fff4c8;border:1px solid #edd68d66;padding:7px 15px;border-radius:15px;text-align:center;white-space:pre-line;font:600 clamp(11px,1vw,15px)/1.5 system-ui;z-index:4';
  document.body.append(this.label);
  this.pool=Array.from({length:N},()=>({life:0,v:new T.Vector3(),p:new T.Vector3(),c:new T.Color()}));
  const g=new T.BufferGeometry();
  for(const k of ['position','color'])g.setAttribute(k,new T.BufferAttribute(new Float32Array(3*N),3).setUsage(T.DynamicDrawUsage));
  this.fx=new T.Points(g,new T.PointsMaterial({size:.098,vertexColors:true,depthWrite:false,transparent:true,opacity:.9}));
  this.fx.visible=this.fx.frustumCulled=false;game.sceneManager.instance.add(this.fx);
 }
 diff(op,prev,next){
  if(!['reap','water'].includes(op)||!Array.isArray(next))return;
  for(const p of next){
   const old=prev.find(x=>x.id===p.id);
   if(old&&(op==='water'?p.wateredAt>Number(old.wateredAt||0):old.status==='fruit_ready'&&p.status!=='fruit_ready'))this.burst(p.id,op);
  }
 }
 burst(id,action){
  const plot=this.game.plantingSystem.plotById.get(String(id));
  if(!plot||!['harvest','heavy-water','water','reap'].includes(action))return;
  const water=action.endsWith('water');
  for(let i=0;i<12;i++){
   const s=this.pool[this.head++%N],a=i*2.4,r=.65+Math.random()*1.3;
   s.p.copy(plot.position);s.p.y+=water?1.6:.55;
   s.v.set(r*Math.cos(a),water?1.4+Math.random():3+Math.random()*2,r*Math.sin(a));
   s.life=1.1;s.c.setHex(water?(i%2?0x74dfff:0xdaffff):(i%2?0xf4c23d:0xffef9a));
  }
  this.fx.visible=true;this.timer=0;
 }
 update(dt){
  if(this.fx.visible){
   let i=0;
   const g=this.fx.geometry;
   for(const s of this.pool)if(s.life>0){
    s.life-=dt;s.v.y-=10*dt;s.p.addScaledVector(s.v,dt);
    if(s.p.y<.27){s.life=0;continue}
    g.attributes.position.setXYZ(i,s.p.x,s.p.y,s.p.z);
    g.attributes.color.setXYZ(i++,s.c.r,s.c.g,s.c.b);
   }
   g.setDrawRange(0,i);this.fx.visible=i>0;
   g.attributes.position.needsUpdate=g.attributes.color.needsUpdate=true;
  }
  if((this.timer-=dt)>0)return;
  this.timer=.25;
  const sys=this.game.plantingSystem;
  let best=30,state;
  for(const [id,p] of sys.plotById){
   const d=p.position.distanceToSquared(sys.player.position),s=sys.stateByPlot.get(id);
   if(d<best&&s?.seedType){best=d;state=s}
  }
  this.label.hidden=!state||!!this.game.panelOpen;
  if(this.label.hidden)return;
  const meta=sys.getCropMeta(state.seedType),phase=sys.visualByPlot.get(state.id)?.userData.currentPhase;
  let en=false;try{en=localStorage.bloomLang==='en'}catch{}
  const stages=en?['','Seed','Sprout','Growing','Mature']:['','Hạt','Nảy mầm','Phát triển','Trưởng thành'];
  const status=state.status==='withered'?(en?'Withered':'Héo'):state.status==='fruit_cooldown'?(en?'Regrowing':'Đang ra quả'):state.status==='fruit_ready'?(en?'Harvest':'Có thể hái'):stages[phase];
  const water=state.wateredAt?(en?'Watered':'Đã tưới'):(en?'Not watered':'Chưa tưới');
  const bands=[...new Set(state.fruits.filter(f=>f?.status==='ready'&&f.qualityBand).map(f=>f.qualityBand))];
  const seconds=Math.max(0,Math.ceil((state.plantedAt+state.growMs-sys.getServerNow())/1000));
  const remaining=['growing','fruit_cooldown'].includes(state.status)&&seconds?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):'';
  const line=[en?state.seedType:meta.name,meta.rarity||meta.rarityKey,status,remaining].filter(Boolean).join(' · ')+'\n'+water+' · '+(en?'Quality: ':'Chất lượng: ')+(bands.join(', ')||'—');
  if(this.label.textContent!==line)this.label.textContent=line;
 }
 dispose(){this.label.remove();this.fx.removeFromParent();this.fx.geometry.dispose();this.fx.material.dispose()}
}
