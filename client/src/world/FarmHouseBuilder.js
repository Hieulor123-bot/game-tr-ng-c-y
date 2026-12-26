import * as THREE from 'three';

function addBox(group, cache, name, size, position, material, castShadow = true) {
    const mesh = new THREE.Mesh(
        cache.getGeometry(`farmhouse-v6-${name}-geometry`, () => new THREE.BoxGeometry(...size)),
        material
    );
    mesh.name = `farmhouse-${name}`;
    mesh.position.set(...position);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
}

/** Cozy red farmhouse matching the BloomGarden environment design board. */
export class FarmHouseBuilder {
    static build(scene, cache, x = -36, z = -36) {
        const group = new THREE.Group();
        group.position.set(x, 0, z);
        group.name = 'farmhouse-v6-cozy-red';

        const redWood = cache.getMaterial('house-v6-red-wood', { color: 0xa83f2d, roughness: 0.89 });
        const redWoodLight = cache.getMaterial('house-v6-red-wood-light', { color: 0xc3563b, roughness: 0.86 });
        const roofMaterial = cache.getMaterial('house-v6-charcoal-roof', { color: 0x272a2e, roughness: 0.94 });
        const trim = cache.getMaterial('house-v6-cream-trim', { color: 0xf0dfbd, roughness: 0.82 });
        const warmWood = cache.getMaterial('house-v6-warm-wood', { color: 0x714329, roughness: 0.91 });
        const stone = cache.getMaterial('house-v6-stone-foundation', { color: 0x77726a, roughness: 0.98 });
        const glass = cache.getMaterial('house-v6-window', {
            color: 0x99d6e7,
            emissive: 0x284e58,
            emissiveIntensity: 0.28,
            roughness: 0.34
        });
        const foliage = cache.getMaterial('house-v6-flowerbox-foliage', { color: 0x4d7b2b, roughness: 0.94 });
        const blossom = cache.getMaterial('house-v6-flowerbox-blossom', { color: 0xf1a5a6, roughness: 0.82 });

        addBox(group, cache, 'foundation', [10.4, 0.65, 8.4], [0, 0.33, 0], stone);
        addBox(group, cache, 'body', [10, 6.2, 8], [0, 3.7, 0], redWood);

        // Shallow slats preserve the handcrafted timber rhythm without a texture atlas.
        const slatGeometry = cache.getGeometry('farmhouse-v6-slat-geometry', () => new THREE.BoxGeometry(9.9, 0.07, 0.07));
        for (let index = 0; index < 8; index += 1) {
            const slat = new THREE.Mesh(slatGeometry, redWoodLight);
            slat.name = 'farmhouse-siding-highlight';
            slat.position.set(0, 1.05 + index * 0.68, 4.025);
            group.add(slat);
        }

        const roofGeometry = cache.getGeometry('farmhouse-v6-gable-roof-geometry', () => new THREE.BoxGeometry(6.6, 0.48, 9.2));
        for (const side of [-1, 1]) {
            const roof = new THREE.Mesh(roofGeometry, roofMaterial);
            roof.name = 'farmhouse-gable-roof';
            roof.position.set(side * 2.48, 7.46, 0);
            roof.rotation.z = side * -0.66;
            roof.castShadow = true;
            roof.receiveShadow = true;
            group.add(roof);
        }

        addBox(group, cache, 'door', [1.85, 3.25, 0.3], [0, 2.16, 4.16], warmWood);
        addBox(group, cache, 'door-frame-top', [2.25, 0.18, 0.18], [0, 3.88, 4.34], trim, false);
        for (const side of [-1, 1]) {
            addBox(group, cache, `door-frame-${side}`, [0.18, 3.58, 0.18], [side * 1.02, 2.18, 4.34], trim, false);
        }

        const windowGeometry = cache.getGeometry('farmhouse-v6-window-geometry', () => new THREE.BoxGeometry(1.55, 1.45, 0.24));
        const mullionV = cache.getGeometry('farmhouse-v6-window-mullion-v', () => new THREE.BoxGeometry(0.12, 1.55, 0.1));
        const mullionH = cache.getGeometry('farmhouse-v6-window-mullion-h', () => new THREE.BoxGeometry(1.68, 0.12, 0.1));
        for (const wx of [-3.15, 3.15]) {
            const windowMesh = new THREE.Mesh(windowGeometry, glass);
            windowMesh.name = 'farmhouse-window';
            windowMesh.position.set(wx, 3.75, 4.1);
            group.add(windowMesh);
            for (const [geometry, depth] of [[mullionV, 4.24], [mullionH, 4.25]]) {
                const mullion = new THREE.Mesh(geometry, trim);
                mullion.position.set(wx, 3.75, depth);
                group.add(mullion);
            }
            addBox(group, cache, `flowerbox-${wx}`, [2.05, 0.34, 0.48], [wx, 2.75, 4.24], warmWood);
            addBox(group, cache, `flowerbox-leaves-${wx}`, [1.75, 0.22, 0.36], [wx, 3.04, 4.29], foliage, false).scale.z = 1.25;
            for (const offset of [-0.55, 0, 0.55]) {
                const flower = new THREE.Mesh(
                    cache.getGeometry('farmhouse-v6-flower-geometry', () => new THREE.OctahedronGeometry(0.13, 0)),
                    blossom
                );
                flower.position.set(wx + offset, 3.22 + Math.abs(offset) * 0.05, 4.48);
                group.add(flower);
            }
        }

        addBox(group, cache, 'porch', [4.5, 0.36, 2.2], [0, 0.76, 4.72], warmWood);
        addBox(group, cache, 'porch-step', [2.35, 0.28, 1.05], [0, 0.38, 5.85], warmWood);
        addBox(group, cache, 'chimney', [1.1, 3.25, 1.1], [-2.55, 8.35, -1.15], stone);
        addBox(group, cache, 'chimney-cap', [1.35, 0.3, 1.35], [-2.55, 10.04, -1.15], warmWood);

        const smoke = new THREE.Group();
        smoke.name = 'farmhouse-chimney-smoke-v6';
        smoke.position.set(-2.55, 10.42, -1.15);
        const smokeMaterial = cache.getMaterial('house-v6-smoke', {
            color: 0xd9d7cf,
            roughness: 1,
            transparent: true,
            opacity: 0.36,
            depthWrite: false
        });
        const smokeGeometry = cache.getGeometry('house-v6-smoke-puff', () => new THREE.DodecahedronGeometry(0.52, 0));
        for (let index = 0; index < 3; index += 1) {
            const puff = new THREE.Mesh(smokeGeometry, smokeMaterial);
            puff.name = `smoke-puff-${index}`;
            puff.position.set(index * 0.28, index * 0.72, -index * 0.1);
            puff.scale.setScalar(0.7 + index * 0.22);
            puff.userData.smokeIndex = index;
            smoke.add(puff);
        }
        group.add(smoke);

        scene.add(group);
        return {
            group,
            smoke,
            collider: { type: 'box', minX: x - 5.5, maxX: x + 5.5, minZ: z - 4.5, maxZ: z + 4.5, name: 'farmhouse' }
        };
    }
}
