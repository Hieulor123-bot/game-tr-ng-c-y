import * as THREE from 'three';
import { mapConfig } from '../data/mapConfig.js';

function createTextTexture(cache, key, text, background, foreground = '#fff8df') {
    if (cache.textures.has(key)) return cache.textures.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#5b3b25';
    context.lineWidth = 16;
    context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    context.fillStyle = foreground;
    context.font = 'bold 58px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return cache.trackTexture(key, texture);
}

function createSellNpc(cache) {
    const npc = new THREE.Group();
    npc.name = 'npc-sell';
    npc.position.set(0, 0, 1.55);

    const skin = cache.getMaterial('npc-sell-skin', { color: 0xffd6ad, roughness: 0.8 });
    const cream = cache.getMaterial('npc-sell-cream', { color: 0xf3ead3, roughness: 0.84 });
    const apron = cache.getMaterial('npc-sell-apron', { color: 0x6b4932, roughness: 0.9 });
    const olive = cache.getMaterial('npc-sell-olive', { color: 0x71805a, roughness: 0.9 });
    const dark = cache.getMaterial('npc-sell-dark', { color: 0x2e2925, roughness: 0.9 });

    const torso = new THREE.Mesh(cache.getGeometry('npc-sell-torso', () => new THREE.BoxGeometry(0.9, 1.15, 0.55)), cream);
    torso.position.y = 1.62;
    torso.castShadow = true;
    npc.add(torso);

    const apronPanel = new THREE.Mesh(cache.getGeometry('npc-sell-apron-panel', () => new THREE.BoxGeometry(0.72, 0.82, 0.06)), apron);
    apronPanel.position.set(0, 1.48, 0.31);
    npc.add(apronPanel);

    // All facial parts and the hat are parented to one pivot. Rotating the head
    // can no longer leave the face/hair/hat behind or turn the complete body.
    const headPivot = new THREE.Group();
    headPivot.name = 'npc-sell-head-pivot';
    headPivot.position.set(0, 2.58, 0);
    npc.add(headPivot);

    const head = new THREE.Mesh(cache.getGeometry('npc-sell-head', () => new THREE.BoxGeometry(0.76, 0.76, 0.7)), skin);
    head.castShadow = true;
    headPivot.add(head);

    const hair = new THREE.Mesh(cache.getGeometry('npc-sell-hair', () => new THREE.BoxGeometry(0.8, 0.22, 0.73)), apron);
    hair.position.set(0, 0.41, -0.01);
    headPivot.add(hair);

    const hatBrim = new THREE.Mesh(cache.getGeometry('npc-sell-hat-brim', () => new THREE.CylinderGeometry(0.5, 0.5, 0.08, 10)), olive);
    hatBrim.position.y = 0.50;
    hatBrim.castShadow = true;
    headPivot.add(hatBrim);

    const hatCrown = new THREE.Mesh(cache.getGeometry('npc-sell-hat-crown', () => new THREE.CylinderGeometry(0.33, 0.39, 0.3, 10)), olive);
    hatCrown.position.y = 0.65;
    hatCrown.castShadow = true;
    headPivot.add(hatCrown);

    const eyeGeometry = cache.getGeometry('npc-sell-eye', () => new THREE.BoxGeometry(0.085, 0.11, 0.045));
    for (const x of [-0.17, 0.17]) {
        const eye = new THREE.Mesh(eyeGeometry, dark);
        eye.position.set(x, 0.08, 0.37);
        headPivot.add(eye);
    }

    const smile = new THREE.Mesh(cache.getGeometry('npc-sell-smile', () => new THREE.BoxGeometry(0.18, 0.04, 0.04)), apron);
    smile.position.set(0, -0.15, 0.37);
    headPivot.add(smile);

    const armGeometry = cache.getGeometry('npc-sell-arm', () => new THREE.BoxGeometry(0.25, 0.85, 0.28));
    for (const x of [-0.58, 0.58]) {
        const arm = new THREE.Mesh(armGeometry, cream);
        arm.position.set(x, 1.55, 0);
        arm.rotation.z = x < 0 ? -0.08 : 0.08;
        arm.castShadow = true;
        npc.add(arm);
    }

    npc.userData.homeRotationY = 0;
    npc.userData.headPivot = headPivot;
    npc.userData.homeHeadRotationY = 0;
    npc.userData.maxHeadYaw = Math.PI * 0.30;
    return npc;
}

function addDecorativeFence(scene, cache, material) {
    const postPositions = Array.from({ length: 13 }, (_, index) => -36 + index * 6).filter((x) => x !== 0);
    const postCount = postPositions.length;
    const openRailSegments = new Set([5, 6]); // 12 m entrance in the middle.
    const railSegmentCount = 12 - openRailSegments.size;
    const railCount = railSegmentCount * 2;
    const postGeometry = cache.getGeometry('decor-fence-post', () => new THREE.BoxGeometry(0.28, 1.7, 0.28));
    const railGeometry = cache.getGeometry('decor-fence-rail', () => new THREE.BoxGeometry(6, 0.14, 0.12));
    const posts = new THREE.InstancedMesh(postGeometry, material, postCount);
    const rails = new THREE.InstancedMesh(railGeometry, material, railCount);
    posts.name = 'decor-fence-posts';
    rails.name = 'decor-fence-rails';
    posts.castShadow = false;
    rails.castShadow = false;

    const dummy = new THREE.Object3D();
    for (let index = 0; index < postPositions.length; index += 1) {
        dummy.position.set(postPositions[index], 0.85, 55);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(index, dummy.matrix);
    }

    let railIndex = 0;
    for (let index = 0; index < 12; index += 1) {
        if (openRailSegments.has(index)) continue;
        for (const y of [0.62, 1.22]) {
            dummy.position.set(-33 + index * 6, y, 55);
            dummy.updateMatrix();
            rails.setMatrixAt(railIndex, dummy.matrix);
            railIndex += 1;
        }
    }
    posts.instanceMatrix.needsUpdate = true;
    rails.instanceMatrix.needsUpdate = true;
    scene.add(posts, rails);

    // Two lightweight collision strips match the visible rails and preserve the
    // central gate, so the player no longer walks through the decorative fence.
    return [
        { type: 'box', minX: -36.5, maxX: -6, minZ: 54.72, maxZ: 55.28, name: 'decor-fence-left' },
        { type: 'box', minX: 6, maxX: 36.5, minZ: 54.72, maxZ: 55.28, name: 'decor-fence-right' }
    ];
}

function addInstancedFlowers(scene, cache, stemMaterial, flowerMaterials) {
    const positions = [];
    for (let index = 0; index < 42; index += 1) {
        const x = -58 + (index * 13 % 116);
        const z = -48 + (index * 29 % 94);
        const plotXs = [-36, -26, -16, -6, 6, 16, 26, 36];
        const plotZs = [-26, -16, -6, 4, 18, 28, 38, 48];
        const insidePlot = plotXs.some((plotX) => plotZs.some((plotZ) => (
            Math.abs(x - plotX) < 3.4 && Math.abs(z - plotZ) < 3.4
        )));
        if (insidePlot) continue;
        positions.push({ x, z, materialIndex: index % flowerMaterials.length });
    }

    const stemGeometry = cache.getGeometry('flower-stem', () => new THREE.CylinderGeometry(0.035, 0.04, 0.55, 5));
    const flowerGeometry = cache.getGeometry('flower-geo', () => new THREE.OctahedronGeometry(0.18, 0));
    const stems = new THREE.InstancedMesh(stemGeometry, stemMaterial, positions.length);
    stems.name = 'world-flower-stems';
    stems.castShadow = false;

    const headsByMaterial = flowerMaterials.map((material, materialIndex) => {
        const count = positions.filter((position) => position.materialIndex === materialIndex).length;
        const mesh = new THREE.InstancedMesh(flowerGeometry, material, count);
        mesh.name = `world-flower-heads-${materialIndex}`;
        mesh.castShadow = false;
        return mesh;
    });

    const dummy = new THREE.Object3D();
    const headIndices = flowerMaterials.map(() => 0);
    positions.forEach((position, stemIndex) => {
        dummy.position.set(position.x, 0.28, position.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stems.setMatrixAt(stemIndex, dummy.matrix);

        dummy.position.y = 0.62;
        dummy.updateMatrix();
        const headMesh = headsByMaterial[position.materialIndex];
        headMesh.setMatrixAt(headIndices[position.materialIndex], dummy.matrix);
        headIndices[position.materialIndex] += 1;
    });

    stems.instanceMatrix.needsUpdate = true;
    headsByMaterial.forEach((mesh) => {
        mesh.instanceMatrix.needsUpdate = true;
        scene.add(mesh);
    });
    scene.add(stems);
}

export class WorldPropsBuilder {
    static build(scene, cache) {
        const colliders = [];
        const interactables = [];
        const clouds = [];
        const wood = cache.getMaterial('props-wood', { color: 0x855c38, roughness: 0.93 });
        const darkWood = cache.getMaterial('props-dark-wood', { color: 0x4b3022, roughness: 0.95 });
        const cream = cache.getMaterial('props-cream', { color: 0xf3ead3, roughness: 0.88 });
        const sage = cache.getMaterial('props-sage', { color: 0x71805a, roughness: 0.92 });
        const green = cache.getMaterial('props-green', { color: 0x6aa85c, roughness: 0.9 });

        const makeSellHouse = (x, z) => {
            const group = new THREE.Group();
            group.name = 'sell-house';
            group.position.set(x, 0, z);

            const floor = new THREE.Mesh(cache.getGeometry('sell-floor', () => new THREE.BoxGeometry(7.8, 0.24, 5.8)), wood);
            floor.position.y = 0.12;
            floor.receiveShadow = true;
            group.add(floor);

            const backWall = new THREE.Mesh(cache.getGeometry('sell-back-wall', () => new THREE.BoxGeometry(7.5, 4.1, 0.38)), cream);
            backWall.position.set(0, 2.17, -2.5);
            backWall.castShadow = backWall.receiveShadow = true;
            group.add(backWall);

            const sideWallGeometry = cache.getGeometry('sell-side-wall', () => new THREE.BoxGeometry(0.38, 4.1, 5.2));
            for (const sideX of [-3.56, 3.56]) {
                const sideWall = new THREE.Mesh(sideWallGeometry, cream);
                sideWall.position.set(sideX, 2.17, 0);
                sideWall.castShadow = sideWall.receiveShadow = true;
                group.add(sideWall);
            }

            const beamGeometry = cache.getGeometry('sell-frame-beam', () => new THREE.BoxGeometry(0.28, 4.35, 0.28));
            for (const sideX of [-3.48, 3.48]) {
                for (const beamZ of [-2.42, 2.42]) {
                    const beam = new THREE.Mesh(beamGeometry, darkWood);
                    beam.position.set(sideX, 2.25, beamZ);
                    beam.castShadow = true;
                    group.add(beam);
                }
            }

            const roofGeometry = cache.getGeometry('sell-roof-panel', () => new THREE.BoxGeometry(4.35, 0.32, 6.35));
            const leftRoof = new THREE.Mesh(roofGeometry, sage);
            leftRoof.position.set(-1.82, 4.63, 0);
            leftRoof.rotation.z = -0.4;
            leftRoof.castShadow = true;
            group.add(leftRoof);
            const rightRoof = new THREE.Mesh(roofGeometry, sage);
            rightRoof.position.set(1.82, 4.63, 0);
            rightRoof.rotation.z = 0.4;
            rightRoof.castShadow = true;
            group.add(rightRoof);

            const awning = new THREE.Mesh(cache.getGeometry('sell-awning', () => new THREE.BoxGeometry(7.15, 0.22, 1.8)), sage);
            awning.position.set(0, 3.68, 2.85);
            awning.rotation.x = -0.15;
            awning.castShadow = true;
            group.add(awning);

            const counter = new THREE.Mesh(cache.getGeometry('sell-counter', () => new THREE.BoxGeometry(6.25, 1.2, 1.05)), darkWood);
            counter.position.set(0, 1.15, 2.68);
            counter.castShadow = true;
            group.add(counter);

            const counterTop = new THREE.Mesh(cache.getGeometry('sell-counter-top', () => new THREE.BoxGeometry(6.6, 0.16, 1.25)), wood);
            counterTop.position.set(0, 1.82, 2.68);
            counterTop.castShadow = true;
            group.add(counterTop);

            const signTexture = createTextTexture(cache, 'sell-house-sign-texture', 'SELL HOUSE', '#71805a');
            const signMaterial = cache.getBasicMaterial('sell-house-sign-material', { map: signTexture, transparent: true });
            const sign = new THREE.Mesh(cache.getGeometry('sell-house-sign-geo', () => new THREE.PlaneGeometry(5.2, 1.6)), signMaterial);
            sign.position.set(0, 4.25, 3.08);
            group.add(sign);

            const npc = createSellNpc(cache);
            npc.userData.worldX = x + npc.position.x;
            npc.userData.worldZ = z + npc.position.z;
            group.add(npc);

            // Sell-house decor uses InstancedMesh per repeated asset type.
            const decorDummy = new THREE.Object3D();
            const setDecorInstances = (mesh, transforms) => {
                transforms.forEach((transform, index) => {
                    decorDummy.position.set(transform.x, transform.y, transform.z);
                    decorDummy.rotation.set(transform.rx || 0, transform.ry || 0, transform.rz || 0);
                    decorDummy.scale.set(transform.sx ?? 1, transform.sy ?? 1, transform.sz ?? 1);
                    decorDummy.updateMatrix();
                    mesh.setMatrixAt(index, decorDummy.matrix);
                });
                mesh.instanceMatrix?.setUsage?.(THREE.StaticDrawUsage);
                mesh.instanceMatrix.needsUpdate = true;
                mesh.computeBoundingBox?.();
                mesh.computeBoundingSphere?.();
                return mesh;
            };

            const lanternGeometry = cache.getGeometry('sell-lantern', () => new THREE.BoxGeometry(0.25, 0.35, 0.25));
            const lanternMaterial = cache.getMaterial('sell-lantern-mat', {
                color: 0xffd36a,
                emissive: 0xffc44d,
                emissiveIntensity: 0.38,
                roughness: 0.72
            });
            const lanterns = setDecorInstances(new THREE.InstancedMesh(lanternGeometry, lanternMaterial, 2), [
                { x: -3.2, y: 3.5, z: 2.4 },
                { x: 3.2, y: 3.5, z: 2.4 }
            ]);
            lanterns.name = 'sell-house-lanterns';
            lanterns.castShadow = false;
            group.add(lanterns);

            const crateGeometry = cache.getGeometry('sell-crate', () => new THREE.BoxGeometry(0.8, 0.6, 0.8));
            const crateTransforms = [
                { x: -4.5, y: 0.4, z: 2.5, ry: 0.2 },
                { x: -4.3, y: 1.0, z: 2.6, ry: -0.1 },
                { x: 4.5, y: 0.4, z: 2.2, ry: -0.3 }
            ];
            const crates = setDecorInstances(new THREE.InstancedMesh(crateGeometry, darkWood, crateTransforms.length), crateTransforms);
            crates.name = 'sell-house-crates';
            crates.castShadow = true;
            group.add(crates);

            const barrelGeometry = cache.getGeometry('sell-barrel', () => new THREE.CylinderGeometry(0.45, 0.45, 1.1, 8));
            const barrelTransforms = [
                { x: -4.8, y: 0.6, z: 1.2 },
                { x: 4.8, y: 0.6, z: 1.0 }
            ];
            const barrels = setDecorInstances(new THREE.InstancedMesh(barrelGeometry, darkWood, barrelTransforms.length), barrelTransforms);
            barrels.name = 'sell-house-barrels';
            barrels.castShadow = true;
            group.add(barrels);

            // Two lightweight produce baskets make the sell area match the
            // concept without creating one mesh per fruit.
            const basketGeometry = cache.getGeometry('sell-produce-basket', () => new THREE.CylinderGeometry(0.48, 0.38, 0.28, 8));
            const baskets = setDecorInstances(new THREE.InstancedMesh(basketGeometry, wood, 2), [
                { x: -3.95, y: 0.22, z: 3.0 },
                { x: 3.95, y: 0.22, z: 2.85 }
            ]);
            baskets.name = 'sell-house-produce-baskets';
            baskets.castShadow = false;
            group.add(baskets);

            const produceGeometry = cache.getGeometry('sell-produce-item', () => new THREE.SphereGeometry(0.14, 6, 4));
            const produceMaterial = cache.getMaterial('sell-produce-mat', { color: 0xe88b43, roughness: 0.82 });
            const produceTransforms = [
                { x: -4.12, y: 0.43, z: 2.94 }, { x: -3.88, y: 0.43, z: 2.93 },
                { x: -4.0, y: 0.55, z: 3.02 }, { x: 3.8, y: 0.43, z: 2.82 },
                { x: 4.04, y: 0.43, z: 2.82 }, { x: 3.92, y: 0.55, z: 2.92 }
            ];
            const produce = setDecorInstances(new THREE.InstancedMesh(produceGeometry, produceMaterial, produceTransforms.length), produceTransforms);
            produce.name = 'sell-house-produce';
            produce.castShadow = false;
            group.add(produce);

            scene.add(group);
            colliders.push(
                { type: 'box', minX: x - 4.2, maxX: x + 4.2, minZ: z - 3.1, maxZ: z + 2.4, name: 'sell-house' },
                { type: 'box', minX: x - 5.35, maxX: x - 3.72, minZ: z + 0.42, maxZ: z + 3.35, name: 'sell-decor-left' },
                { type: 'box', minX: x + 3.72, maxX: x + 5.35, minZ: z + 0.32, maxZ: z + 3.2, name: 'sell-decor-right' }
            );
            interactables.push({
                id: 'sell-house',
                type: 'sell',
                x,
                z: z + 7.5,
                radius: 6.5,
                label: 'Mở Nhà Sell',
                buttonLabel: 'BÁN'
            });
            return { group, npc };
        };

        const sellHouse = makeSellHouse(mapConfig.sellHouse.x, mapConfig.sellHouse.z);

        const signGroup = new THREE.Group();
        signGroup.position.set(0, 0, -56);
        const postGeometry = cache.getGeometry('big-sign-post', () => new THREE.BoxGeometry(0.5, 4, 0.5));
        for (const x of [-3.3, 3.3]) {
            const post = new THREE.Mesh(postGeometry, wood);
            post.position.set(x, 2, 0);
            post.castShadow = true;
            signGroup.add(post);
        }
        const signTexture = createTextTexture(cache, 'bloom-main-sign-texture', 'BLOOM GARDEN', '#6b9a50');
        const signMaterial = cache.getBasicMaterial('bloom-main-sign-material', { map: signTexture });
        const board = new THREE.Mesh(cache.getGeometry('bloom-main-sign-board', () => new THREE.PlaneGeometry(8, 2.5)), signMaterial);
        board.position.set(0, 3.4, 0.05);
        signGroup.add(board);
        scene.add(signGroup);

        const crateGeometry = cache.getGeometry('crate-geo', () => new THREE.BoxGeometry(1.35, 1.1, 1.35));
        const barrelGeometry = cache.getGeometry('barrel-geo', () => new THREE.CylinderGeometry(0.65, 0.72, 1.35, 10));
        [[54, 17], [51.5, 18.5], [31, -27], [39, -27], [mapConfig.sellHouse.x + 5, mapConfig.sellHouse.z + 2]].forEach(([x, z], index) => {
            const prop = new THREE.Mesh(index % 2 ? barrelGeometry : crateGeometry, index % 2 ? cream : wood);
            prop.position.set(x, 0.65, z);
            prop.rotation.y = index * 0.5;
            prop.castShadow = true;
            scene.add(prop);
        });

        colliders.push(...addDecorativeFence(scene, cache, wood));

        const flowerMaterials = [
            cache.getMaterial('flower-pink', { color: 0xf28ba8 }),
            cache.getMaterial('flower-yellow', { color: 0xf7d96b }),
            cache.getMaterial('flower-purple', { color: 0xb997d8 })
        ];
        addInstancedFlowers(scene, cache, green, flowerMaterials);

        const hillMaterial = cache.getMaterial('hill-mat', { color: 0x6d9f5b, roughness: 1 });
        const hillGeometry = cache.getGeometry('hill-geo', () => new THREE.SphereGeometry(18, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2));
        [[-72, 66], [-38, 75], [2, 78], [42, 74], [78, 62]].forEach(([x, z], index) => {
            const hill = new THREE.Mesh(hillGeometry, hillMaterial);
            hill.position.set(x, -2.8, z);
            hill.scale.set(1.4 + index * 0.08, 0.7 + (index % 2) * 0.12, 1);
            scene.add(hill);
        });

        const cloudMaterial = cache.getMaterial('cloud-mat', { color: 0xffffff, transparent: true, opacity: 0.75, roughness: 1 });
        const cloudGeometry = cache.getGeometry('cloud-geo', () => new THREE.SphereGeometry(2.4, 8, 6));
        for (let index = 0; index < 5; index += 1) {
            const cloud = new THREE.Group();
            for (let puffIndex = 0; puffIndex < 4; puffIndex += 1) {
                const puff = new THREE.Mesh(cloudGeometry, cloudMaterial);
                puff.position.set(puffIndex * 2.4, Math.sin(puffIndex) * 0.5, 0);
                puff.scale.set(1.2, 0.65, 0.75);
                cloud.add(puff);
            }
            cloud.position.set(-80 + index * 34, 34 + (index % 2) * 5, 45 + index * 4);
            scene.add(cloud);
            clouds.push(cloud);
        }

        return { colliders, interactables, clouds, npc: sellHouse.npc };
    }
}
