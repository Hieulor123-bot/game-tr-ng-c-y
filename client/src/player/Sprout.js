import * as T from 'three';
// Original animated rig remains authoritative. Replace meshes only while nearby.
export class Sprout {
 constructor(player,assets){
  this.player=player;this.assets=assets;
  this.ready=this.init()
 }
 async init(){
  try{
   const h=await this.assets.borrow('sprout');
   if(this.dead){h.release();return false}
   const nodes=[...h.node.children],p=this.player.parts;
   if(nodes.length!==6||nodes.some(n=>!n.isMesh||!(n.name==='body'||p[n.name]?.isGroup))){h.release();return false}
   this.handle=h;this.nodes=nodes;
   this.original=Object.values(p).filter(o=>o.isMesh).map(o=>[o,o.visible]);
   for(const n of nodes){
    n.castShadow=true;n.receiveShadow=true;n.visible=false;
    (n.name==='body'?this.player.instance:p[n.name]).add(n)
   }
   this.contact=new T.Mesh(new T.PlaneGeometry(2.36,1.68),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 st;void main(){st=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st;void main(){float r=length(st);gl_FragColor=vec4(.063,.027,.085,.64*(1.-smoothstep(.05,.49,r)));}`
   }));
   this.contact.rotation.x=-Math.PI/2;
   this.player.instance.add(this.contact);
   this.body=nodes.find(n=>n.name==='body');
   return true
  }catch(e){if(!this.dead)console.warn('Default outfit retained',e);return false}
 }
 update(camera){
  if(!this.nodes)return;
  const show=camera.position.distanceTo(this.player.position)<(this.show?38:35)*camera.zoom;
  if(show!==this.show){
   for(const [o,was] of this.original)o.visible=!show&&was;
   for(const o of this.nodes)o.visible=show;
   this.contact.visible=show;this.show=show
  }
  if(show){
   const pos=this.player.position;
   const path=Math.abs(pos.x)<2.8||Math.abs(pos.z-10)<2.8;
   const stones=Math.abs(pos.x)<1.84&&Math.abs(pos.z-19)<6.3;
   this.contact.position.y=(stones?.14:path?.082:.016)-pos.y;
   this.contact.scale.setScalar(1/(1+Math.max(pos.y,0)*.4));
   const t=this.player.parts.torso;
   this.body.rotation.copy(t.rotation);
   this.body.position.set(t.position.x+1.55*Math.sin(t.rotation.z),t.position.y-1.55,t.position.z)
  }
 }
 dispose(){
  this.dead=true;
  if(!this.nodes)return;
  for(const [o,was] of this.original)o.visible=was;
  for(const o of this.nodes){o.visible=true;o.position.set(0,0,0);o.rotation.set(0,0,0);this.handle.node.add(o)}
  this.contact.removeFromParent();this.contact.geometry.dispose();this.contact.material.dispose();
  this.handle.release();this.nodes=null
 }
}
