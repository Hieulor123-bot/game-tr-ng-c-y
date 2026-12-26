import * as THREE from 'three';

export class BarnBuilder {
    static build(scene, cache, x = 36, z = -36) {
        const group = new THREE.Group();
        group.position.set(x, 0, z);
        group.name = 'barn';
        const red = cache.getMaterial('barn-red', { color: 0xb64d43, roughness: 0.88 });
        const dark = cache.getMaterial('barn-dark', { color: 0x3f3b3a, roughness: 0.9 });
        const trim = cache.getMaterial('barn-trim', { color: 0xf0d8b2, roughness: 0.86 });

        const body = new THREE.Mesh(cache.getGeometry('barn-body', () => new THREE.BoxGeometry(11, 7, 8)), red);
        body.position.y = 3.5;
        body.castShadow = body.receiveShadow = true;
        group.add(body);

        const roof = new THREE.Mesh(cache.getGeometry('barn-roof', () => new THREE.ConeGeometry(7.4, 4, 4)), dark);
        roof.position.y = 8.8;
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.16, 1, 1.05);
        roof.castShadow = true;
        group.add(roof);

        const door = new THREE.Mesh(cache.getGeometry('barn-door', () => new THREE.BoxGeometry(3.2, 4.2, 0.28)), dark);
        door.position.set(0, 2.1, 4.08);
        group.add(door);
        const crossA = new THREE.Mesh(cache.getGeometry('barn-cross', () => new THREE.BoxGeometry(0.22, 4.3, 0.18)), trim);
        crossA.position.set(0, 2.1, 4.25);
        crossA.rotation.z = Math.PI / 4;
        group.add(crossA);
        const crossB = crossA.clone();
        crossB.rotation.z = -Math.PI / 4;
        group.add(crossB);

        scene.add(group);
        return {
            group,
            collider: { type: 'box', minX: x - 6, maxX: x + 6, minZ: z - 4.6, maxZ: z + 4.6, name: 'barn' }
        };
    }
}
