import * as T from 'three';
import {catalog} from '../data/assets.js';
function free(asset){
 const resources=new Set();
 if(asset?.isTexture)resources.add(asset);
 for(const scene of asset?.scenes??[])scene.traverse(o=>{
  if(o.geometry)resources.add(o.geometry);
  if(o.skeleton)resources.add(o.skeleton);
  for(const m of [o.material].flat())if(m){
   resources.add(m);
   for(const x of Object.values(m))if(x?.isTexture)resources.add(x);
  }
 });
 for(const x of resources){x.dispose();if(x.isTexture)x.image?.close?.()}
}
export class AssetManager {
 constructor(renderer,manifest=catalog,idle=15000){
  this.renderer=renderer;this.manifest=manifest;this.idle=idle;this.cache=new Map();this.closed=false;
 }
 async loaders(){
  return this.modules??=Promise.all([import('../../vendor/loaders/GLTFLoader.js'),import('../../vendor/loaders/KTX2Loader.js')]).then(([{GLTFLoader},{KTX2Loader}])=>{
   if(this.closed)throw Error('closed');
   this.ktx=new KTX2Loader().setTranscoderPath('/vendor/libs/basis/').setWorkerLimit(2).detectSupport(this.renderer);
   return new GLTFLoader().setKTX2Loader(this.ktx);
  })
 }
 async load(spec){
  const url=spec.url+'?rev='+encodeURIComponent(spec.version);
  if(spec.type==='model')return (await this.loaders()).loadAsync(url);
  let t;
  if(spec.url.endsWith('.ktx2')){await this.loaders();t=await this.ktx.loadAsync(url)}
  else t=await new T.TextureLoader().loadAsync(url);
  if(spec.srgb)t.colorSpace=T.SRGBColorSpace;
  return t
 }
 async acquire(id){
  if(this.closed)throw Error('AssetManager closed');
  const spec=this.manifest[id];
  if(!spec?.license||!spec.source||!spec.version||!spec.url.startsWith('/assets/'))throw Error('Unregistered asset '+id);
  const key=id+'@'+spec.version;
  let e=this.cache.get(key);
  if(!e){
   e={refs:0,pool:[],key};this.cache.set(key,e);
   // A stalled image/worker must not block the fallback forever.
   let timeout;
   const limit=new Promise((_,reject)=>{
    timeout=setTimeout(()=>reject(Error('Asset timeout: '+id)),spec.timeoutMs??15000);
    timeout.unref?.();
   });
   const incoming=this.load(spec).then(value=>{
    if(this.closed||this.cache.get(key)!==e){free(value);throw Error('Asset request obsolete')}
    e.value=value;return value
   });
   e.ready=Promise.race([incoming,limit]).finally(()=>clearTimeout(timeout)).catch(err=>{
    if(this.cache.get(key)===e)this.cache.delete(key);
    throw err;
   });
  }
  clearTimeout(e.timer);e.refs++;
  const value=await e.ready;
  if(this.closed)throw Error('AssetManager closed');
  let released=false;
  return {value,release:()=>{
   if(released||this.closed)return;
   released=true;
   if(--e.refs===0){
    e.timer=setTimeout(()=>{if(!e.refs){this.cache.delete(key);e.pool.length=0;free(value)}},this.idle);
    e.timer.unref?.();
   }
  },entry:e}
 }
 async preload(...ids){
  return Promise.allSettled(ids.map(async id=>{const r=await this.acquire(id);r.release()}))
 }
 // Static meshes only. Pool resets root transforms. Treat shared geometry/material as immutable.
 async borrow(id){
  const h=await this.acquire(id),pool=h.entry.pool;
  const src=h.value.scene;
  if(!src){h.release();throw Error('Not a model')}
  const node=pool.pop()??src.clone(true);
  let done=false;
  return {node,release:()=>{
   if(done)return;
   done=true;node.removeFromParent();
   if(!this.closed&&pool.length<4){node.copy(src,false);pool.push(node)}
   h.release()
  }}
 }
 dispose(){
  this.closed=true;
  for(const e of this.cache.values()){clearTimeout(e.timer);e.pool.length=0;free(e.value)}
  this.cache.clear();this.ktx?.dispose()
 }
}
