// Node 24. Use real geometry and scene traversal. Canvas drawing and GPU submission excluded.
import {registerHooks} from 'node:module'
import fs from 'node:fs'
const three=new URL('../client/vendor/three.module.min.js',import.meta.url).href
registerHooks({resolve(s,c,next){return s==='three'?{url:three,shortCircuit:true}:next(s,c)}})
const T=await import(three)
const ctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})},{get:(o,k)=>o[k]||(()=>{})})
globalThis.document={createElement:()=>({getContext:()=>ctx})}
globalThis.window={innerWidth:1280,innerHeight:720}
const src=s=>import('../client/src/'+s+'.js')
const {FarmWorld}=await src('world/FarmWorld'),{ResourceCache}=await src('core/ResourceCache'),{EnvironmentAnimator}=await src('environment/EnvironmentAnimator'),{CropModelBuilder}=await src('systems/CropModelBuilder'),{Player}=await src('player/Player')
const q={mode:'auto',lowPower:true},scene=new T.Scene(),cache=new ResourceCache(),anim=new EnvironmentAnimator(q)
const start=performance.now(),world=new FarmWorld(scene,cache,anim,q),builder=new CropModelBuilder(),player=new Player()
player.instance.position.set(0,0,10);scene.add(player.instance)
const crops='carrot wheat cabbage corn tomato watermelon pineapple grape'.split(' ')
for(const [i,p] of world.plots.entries()){
 const type=crops[i%8],m=builder.buildCropModel(type,4)
 p.getObjectByName('cropAnchor').add(m);anim.registerCrop(m,{cropType:type,phase:4,plotId:p.userData.id})
}
const loadMs=performance.now()-start,camera=new T.PerspectiveCamera(55,16/9,.1,180),fr=new T.Frustum(),mat=new T.Matrix4()
camera.position.set(0,9,24);camera.lookAt(0,1,5);camera.updateMatrixWorld()
fr.setFromProjectionMatrix(mat.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
let submissions,instances,times=[]
function visit(o){if(!o.isMesh)return;instances+=o.isInstancedMesh?o.count:1;if(!o.frustumCulled||fr.intersectsObject(o))submissions++}
for(let i=0;i<1250;i++){
 const t=performance.now();anim.update(1/60);world.update(1/60,player.position);scene.updateMatrixWorld()
 submissions=instances=0;scene.traverseVisible(visit);if(i>=50)times.push(performance.now()-t)
}
console.log(JSON.stringify({loadMs,instances,visibleMeshEstimate:submissions,cpuMeanMs:times.reduce((a,b)=>a+b)/times.length,cpuP95Ms:times.sort((a,b)=>a-b)[1140],rss:process.memoryUsage().rss,heap:process.memoryUsage().heapUsed,frames:times.length},null,2))
if(process.argv[2])await import(process.argv[2]).then(m=>m.dump({scene,T,world,player,anim,builder,cache}))
