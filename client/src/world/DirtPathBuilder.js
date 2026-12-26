import * as THREE from 'three';

export class DirtPathBuilder {
    static build(scene, cache) {
        const group = new THREE.Group();
        group.name = 'dirt-paths';
        const material = cache.getMaterial('path-dirt', {
            color: 0xc5a070,
            roughness: 1,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2
        });
        const paths = [
            { x: 0, z: -8, width: 5.5, depth: 120, vertical: true },
            { x: 0, z: 10, width: 110, depth: 5.5, vertical: false },
            { x: -36, z: -28, width: 5.0, depth: 35, vertical: true },
            { x: 36, z: -28, width: 5.0, depth: 35, vertical: true }
        ];
        
        for (let i = 0; i < paths.length; i++) {
            const item = paths[i];
            const shape = new THREE.Shape();
            const w = item.width / 2;
            const d = item.depth / 2;
            
            if (item.vertical) {
                // Vertical path with wavy edges
                shape.moveTo(-w, -d);
                for (let z = -d; z <= d; z += 5) {
                    const noise = Math.sin(z * 0.2 + i) * 0.4;
                    shape.lineTo(-w + noise, z);
                }
                shape.lineTo(w, d);
                for (let z = d; z >= -d; z -= 5) {
                    const noise = Math.cos(z * 0.2 + i) * 0.4;
                    shape.lineTo(w + noise, z);
                }
            } else {
                // Horizontal path with wavy edges
                shape.moveTo(-w, -d);
                for (let x = -w; x <= w; x += 5) {
                    const noise = Math.sin(x * 0.2 + i) * 0.4;
                    shape.lineTo(x, -d + noise);
                }
                shape.lineTo(w, d);
                for (let x = w; x >= -w; x -= 5) {
                    const noise = Math.cos(x * 0.2 + i) * 0.4;
                    shape.lineTo(x, d + noise);
                }
            }
            
            const geometry = cache.getGeometry(`path-natural-${i}`, () => new THREE.ShapeGeometry(shape));
            const path = new THREE.Mesh(geometry, material);
            path.rotation.x = -Math.PI / 2;
            path.position.set(item.x, 0.065, item.z);
            path.receiveShadow = true;
            group.add(path);
        }
        scene.add(group);
        return group;
    }
}
