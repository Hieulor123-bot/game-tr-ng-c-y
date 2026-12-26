import * as THREE from 'three';

function boxCollider(minX, maxX, minZ, maxZ, name) {
    return { type: 'box', minX, maxX, minZ, maxZ, name };
}

function addUniqueTransform(target, seen, x, y, z) {
    const key = `${x.toFixed(3)}:${y.toFixed(3)}:${z.toFixed(3)}`;
    if (seen.has(key)) return;
    seen.add(key);
    target.push([x, y, z]);
}

function createStaticInstances(geometry, material, transforms, name, { castShadow = false } = {}) {
    if (!transforms.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
    mesh.name = name;
    mesh.castShadow = Boolean(castShadow);
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;

    const dummy = new THREE.Object3D();
    transforms.forEach(([x, y, z], index) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox?.();
    mesh.computeBoundingSphere?.();
    return mesh;
}

export class FenceBuilder {
    static build(scene, cache, halfSize = 70, quality = {}) {
        const group = new THREE.Group();
        group.name = 'farm-fence';
        group.userData.instanced = true;

        const material = cache.getMaterial('fence-wood', { color: 0x8a5a32, roughness: 0.9 });
        const postGeometry = cache.getGeometry('fence-post', () => new THREE.BoxGeometry(0.34, 2.2, 0.34));
        const railXGeometry = cache.getGeometry('fence-rail-x', () => new THREE.BoxGeometry(4.9, 0.2, 0.24));
        const railZGeometry = cache.getGeometry('fence-rail-z', () => new THREE.BoxGeometry(0.24, 0.2, 4.9));
        const colliders = [];
        const posts = [];
        const railsX = [];
        const railsZ = [];
        const seenPosts = new Set();
        const seenRailsX = new Set();
        const seenRailsZ = new Set();

        const addHorizontal = (z, startX, endX) => {
            for (let x = startX; x <= endX; x += 5) {
                addUniqueTransform(posts, seenPosts, x, 1.1, z);
                if (x + 5 <= endX) {
                    for (const y of [0.85, 1.55]) {
                        addUniqueTransform(railsX, seenRailsX, x + 2.5, y, z);
                    }
                }
            }
            colliders.push(boxCollider(startX - 0.3, endX + 0.3, z - 0.35, z + 0.35, 'fence'));
        };

        const addVertical = (x, startZ, endZ) => {
            for (let z = startZ; z <= endZ; z += 5) {
                addUniqueTransform(posts, seenPosts, x, 1.1, z);
                if (z + 5 <= endZ) {
                    for (const y of [0.85, 1.55]) {
                        addUniqueTransform(railsZ, seenRailsZ, x, y, z + 2.5);
                    }
                }
            }
            colliders.push(boxCollider(x - 0.35, x + 0.35, startZ - 0.3, endZ + 0.3, 'fence'));
        };

        addHorizontal(-halfSize, -halfSize, -7.5);
        addHorizontal(-halfSize, 7.5, halfSize);
        addHorizontal(halfSize, -halfSize, halfSize);
        addVertical(-halfSize, -halfSize, halfSize);
        addVertical(halfSize, -halfSize, halfSize);

        // Static rails contribute little visually to the shadow map. Keeping only
        // the instanced posts as casters preserves depth while cutting the shadow pass.
        const allowPostShadows = !quality.lowPower && !quality.softwareRenderer;
        const postMesh = createStaticInstances(postGeometry, material, posts, 'fence-posts-instanced', {
            castShadow: allowPostShadows
        });
        const railXMesh = createStaticInstances(railXGeometry, material, railsX, 'fence-rails-x-instanced');
        const railZMesh = createStaticInstances(railZGeometry, material, railsZ, 'fence-rails-z-instanced');
        for (const mesh of [postMesh, railXMesh, railZMesh]) {
            if (mesh) group.add(mesh);
        }

        group.userData.instanceCounts = {
            posts: posts.length,
            railsX: railsX.length,
            railsZ: railsZ.length
        };
        scene.add(group);
        return { group, colliders };
    }
}
