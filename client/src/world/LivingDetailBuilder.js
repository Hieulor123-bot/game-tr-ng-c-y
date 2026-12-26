import * as THREE from 'three';
import { LIVING_DETAIL_LAYOUT } from '../data/livingDetailLayout.js';

export class LivingDetailBuilder {
  static build(scene, cache, quality = {}) {
    const low = Boolean(quality.lowPower || quality.softwareRenderer);
    const layout = low ? LIVING_DETAIL_LAYOUT.filter((_, i) => i % 2 === 0) : LIVING_DETAIL_LAYOUT;
    const grassGeo = cache.getGeometry('living-detail-grass', () => new THREE.ConeGeometry(0.10, 0.55, 4));
    const stoneGeo = cache.getGeometry('living-detail-stone', () => new THREE.DodecahedronGeometry(0.18, 0));
    const flowerGeo = cache.getGeometry('living-detail-flower', () => new THREE.OctahedronGeometry(0.10, 0));
    const grassMat = cache.getMaterial('living-detail-grass-mat', { color: 0x3d7a3d, roughness: 0.95 });
    const stoneMat = cache.getMaterial('living-detail-stone-mat', { color: 0x87907d, roughness: 1 });
    const flowerMat = cache.getMaterial('living-detail-flower-mat', { color: 0xf2b5c8, roughness: 0.9 });
    const groups = [[],[],[]];
    layout.forEach((p,i)=>groups[p.variant===3?2:(p.variant===2?1:0)].push(p));
    const make=(name,geo,mat,items,y)=>{
      const mesh=new THREE.InstancedMesh(geo,mat,items.length); mesh.name=name; mesh.castShadow=false; mesh.receiveShadow=false;
      const d=new THREE.Object3D(); items.forEach((p,i)=>{d.position.set(p.x,y,p.z);d.rotation.set(0,(i*2.399)%6.283,0);d.scale.setScalar(p.scale);d.updateMatrix();mesh.setMatrixAt(i,d.matrix)});
      mesh.instanceMatrix.needsUpdate=true; mesh.frustumCulled=false; scene.add(mesh); return mesh;
    };
    return [make('living-grass-detail',grassGeo,grassMat,groups[0],0.28),make('living-stone-detail',stoneGeo,stoneMat,groups[1],0.14),make('living-flower-detail',flowerGeo,flowerMat,groups[2],0.5)];
  }
}
