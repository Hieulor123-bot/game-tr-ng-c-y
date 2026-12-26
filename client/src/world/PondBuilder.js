import * as THREE from 'three';

const POND_SEGMENTS = 48;

function shorelineRadius(theta) {
    // Deterministic, smooth profile. The same function feeds both the visual
    // mesh and the collision profile, so shoreline and collider cannot drift.
    return 8.15
        + Math.sin(theta * 3) * 0.62
        + Math.cos(theta * 5) * 0.3
        + Math.sin(theta * 2 + 0.8) * 0.18;
}

function applyInstances(mesh, transforms) {
    const dummy = new THREE.Object3D();
    transforms.forEach((transform, index) => {
        dummy.position.set(transform.x, transform.y, transform.z);
        dummy.rotation.set(transform.rx || 0, transform.ry || 0, transform.rz || 0);
        dummy.scale.set(transform.sx ?? 1, transform.sy ?? 1, transform.sz ?? 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix?.setUsage?.(THREE.StaticDrawUsage);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox?.();
    mesh.computeBoundingSphere?.();
    return mesh;
}

export class PondBuilder {
    static build(scene, cache, x = 41, z = 40, quality = {}) {
        const group = new THREE.Group();
        group.position.set(x, 0.02, z);
        group.name = 'pond';

        const radii = [];
        const pondShape = new THREE.Shape();
        for (let index = 0; index < POND_SEGMENTS; index += 1) {
            const theta = (index / POND_SEGMENTS) * Math.PI * 2;
            const radius = shorelineRadius(theta);
            radii.push(radius);
            const px = Math.cos(theta) * radius;
            const py = Math.sin(theta) * radius;
            if (index === 0) pondShape.moveTo(px, py);
            else pondShape.lineTo(px, py);
        }
        pondShape.closePath();

        const waterMaterial = cache.getMaterial('pond-water', {
            color: 0x58bdd9,
            transparent: true,
            opacity: quality.lowPower ? 0.80 : 0.76,
            roughness: quality.lowPower ? 0.28 : 0.16,
            metalness: 0.04,
            emissive: 0x0b4657,
            emissiveIntensity: quality.lowPower ? 0.015 : 0.028
        });
        const waterGeometry = cache.getGeometry('pond-natural-geo-v1914', () => new THREE.ShapeGeometry(pondShape));
        const water = new THREE.Mesh(waterGeometry, waterMaterial);
        water.name = 'pond-water';
        water.rotation.x = -Math.PI / 2;
        water.receiveShadow = true;
        group.add(water);

        // One low-cost inner current line gives the flat ShapeGeometry a clear
        // sense of flow.  It is opaque-line geometry, not another full pond
        // transparency layer, so mobile overdraw remains bounded.
        const highlightGeometry = cache.getGeometry('pond-current-highlight-v6', () => {
            const points = [];
            for (let index = 0; index < POND_SEGMENTS; index += 1) {
                const theta = (index / POND_SEGMENTS) * Math.PI * 2;
                const radius = shorelineRadius(theta) * (0.76 + Math.sin(theta * 4 + 0.4) * 0.035);
                points.push(new THREE.Vector3(Math.cos(theta) * radius, 0.085, -Math.sin(theta) * radius));
            }
            return new THREE.BufferGeometry().setFromPoints(points);
        });
        const highlightMaterial = cache.getBasicMaterial('pond-current-highlight-mat-v6', {
            color: 0xbcecf2,
            transparent: true,
            opacity: quality.lowPower ? 0.12 : 0.24,
            depthWrite: false,
            toneMapped: false
        });
        const waterHighlight = new THREE.LineLoop(highlightGeometry, highlightMaterial);
        waterHighlight.name = 'pond-current-highlight';
        waterHighlight.frustumCulled = false;
        group.add(waterHighlight);

        // Shore rocks: one InstancedMesh and deterministic transforms.
        const rockMaterial = cache.getMaterial('pond-rock', { color: 0x8b918f, roughness: 0.98 });
        const rockGeometry = cache.getGeometry('pond-rock-geo', () => new THREE.DodecahedronGeometry(0.9, 0));
        const rockTransforms = Array.from({ length: 20 }, (_, index) => {
            // Offset samples so no shoreline rock intersects the west fishing dock.
            const theta = ((index + 0.5) / 20) * Math.PI * 2;
            const radius = shorelineRadius(theta) + 0.48 + (index % 3) * 0.1;
            return {
                x: Math.cos(theta) * radius,
                y: 0.28,
                z: Math.sin(theta) * radius,
                sx: 0.58 + (index % 4) * 0.1,
                sy: 0.42 + (index % 3) * 0.09,
                sz: 0.62 + ((index * 3) % 5) * 0.08,
                rx: (index % 5) * 0.21,
                ry: index * 0.63
            };
        });
        const rocks = applyInstances(new THREE.InstancedMesh(rockGeometry, rockMaterial, rockTransforms.length), rockTransforms);
        rocks.name = 'pond-shore-rocks';
        rocks.castShadow = false;
        rocks.receiveShadow = true;
        group.add(rocks);

        // Reeds: one draw call. Keep them away from the fishing-dock corridor.
        const reedMaterial = cache.getMaterial('pond-reed', { color: 0x4a7c44, roughness: 0.9 });
        const reedGeometry = cache.getGeometry('pond-reed-geo', () => new THREE.CylinderGeometry(0.05, 0.08, 1.5, 4));
        const reedAngles = [0.15, 0.42, 0.72, 1.08, 1.42, 1.78, 2.16, 4.12, 4.48, 4.85, 5.28, 5.72];
        const reedTransforms = reedAngles.map((theta, index) => {
            const radius = shorelineRadius(theta) - 0.22;
            return {
                x: Math.cos(theta) * radius,
                y: 0.7,
                z: Math.sin(theta) * radius,
                sx: 0.82 + (index % 3) * 0.12,
                sy: 0.78 + (index % 4) * 0.08,
                sz: 0.82 + ((index + 1) % 3) * 0.12,
                rx: ((index % 3) - 1) * 0.06,
                rz: (((index + 1) % 3) - 1) * 0.06
            };
        });
        const reeds = applyInstances(new THREE.InstancedMesh(reedGeometry, reedMaterial, reedTransforms.length), reedTransforms);
        reeds.name = 'pond-reeds';
        reeds.castShadow = false;
        group.add(reeds);

        // Lily pads: one draw call, fixed positions to prevent map changes on reload.
        const lilyMaterial = cache.getMaterial('pond-lily', { color: 0x2d5a27, roughness: 0.8 });
        const lilyGeometry = cache.getGeometry('pond-lily-geo', () => {
            const shape = new THREE.Shape();
            shape.absarc(0, 0, 0.6, 0.18, Math.PI * 1.88);
            shape.lineTo(0, 0);
            shape.closePath();
            return new THREE.ShapeGeometry(shape);
        });
        const lilyTransforms = [
            { x: -2.7, y: 0.045, z: 2.1, sx: 0.78, sy: 0.78, sz: 0.78, rx: -Math.PI / 2, rz: 0.4 },
            { x: 1.9, y: 0.045, z: 2.8, sx: 0.62, sy: 0.62, sz: 0.62, rx: -Math.PI / 2, rz: 1.2 },
            { x: 3.2, y: 0.045, z: -1.4, sx: 0.72, sy: 0.72, sz: 0.72, rx: -Math.PI / 2, rz: 2.1 },
            { x: -1.1, y: 0.045, z: -3.1, sx: 0.58, sy: 0.58, sz: 0.58, rx: -Math.PI / 2, rz: 0.8 },
            { x: 0.4, y: 0.045, z: 0.9, sx: 0.48, sy: 0.48, sz: 0.48, rx: -Math.PI / 2, rz: 2.8 },
            { x: 4.1, y: 0.045, z: 1.1, sx: 0.52, sy: 0.52, sz: 0.52, rx: -Math.PI / 2, rz: 1.7 }
        ];
        const lilies = applyInstances(new THREE.InstancedMesh(lilyGeometry, lilyMaterial, lilyTransforms.length), lilyTransforms);
        lilies.name = 'pond-lily-pads';
        lilies.castShadow = false;
        group.add(lilies);

        const woodMaterial = cache.getMaterial('bridge-wood', { color: 0x855c38, roughness: 0.92 });

        const bridgePlankGeometry = cache.getGeometry('bridge-plank', () => new THREE.BoxGeometry(2.9, 0.24, 0.72));
        const bridgeTransforms = Array.from({ length: 11 }, (_, offset) => {
            const index = offset - 5;
            return {
                x: index * 0.68,
                y: 0.55 + Math.cos(index / 5 * Math.PI) * 0.25,
                z: 0,
                rz: -Math.sin(index / 5 * Math.PI) * 0.06
            };
        });
        const bridge = applyInstances(new THREE.InstancedMesh(bridgePlankGeometry, woodMaterial, bridgeTransforms.length), bridgeTransforms);
        bridge.name = 'pond-bridge-planks';
        bridge.castShadow = true;
        group.add(bridge);

        // Lightweight fishing dock on the west shore.
        const dockPlankGeometry = cache.getGeometry('fishing-dock-plank', () => new THREE.BoxGeometry(0.68, 0.22, 2.45));
        const dockPlankTransforms = Array.from({ length: 6 }, (_, index) => ({
            x: -9.25 + index * 0.62,
            y: 0.44,
            z: 0
        }));
        const dockPlanks = applyInstances(new THREE.InstancedMesh(dockPlankGeometry, woodMaterial, dockPlankTransforms.length), dockPlankTransforms);
        dockPlanks.name = 'fishing-dock-planks';
        dockPlanks.castShadow = true;
        group.add(dockPlanks);

        const dockPostGeometry = cache.getGeometry('fishing-dock-post', () => new THREE.BoxGeometry(0.2, 1.15, 0.2));
        const dockPostTransforms = [];
        for (const postX of [-9.35, -6.15]) {
            for (const postZ of [-1.12, 1.12]) dockPostTransforms.push({ x: postX, y: 0.42, z: postZ });
        }
        const dockPosts = applyInstances(new THREE.InstancedMesh(dockPostGeometry, woodMaterial, dockPostTransforms.length), dockPostTransforms);
        dockPosts.name = 'fishing-dock-posts';
        dockPosts.castShadow = true;
        group.add(dockPosts);

        scene.add(group);
        return {
            group,
            water,
            waterHighlight,
            fishingPoint: { x: x - 10.8, z: z - 1.8 },
            collider: {
                type: 'radial',
                x,
                z,
                // ShapeGeometry is rotated -90° around X, which mirrors its local Y
                // into world -Z. Reverse the sampled profile so collision follows
                // the rendered shoreline in world coordinates.
                radii: radii.map((_, index) => radii[(POND_SEGMENTS - index) % POND_SEGMENTS]),
                segments: POND_SEGMENTS,
                angleOffset: 0,
                name: 'pond',
                exclusions: [
                    { minX: x - 10.8, maxX: x - 5.55, minZ: z - 1.95, maxZ: z + 1.95, name: 'fishing-dock' },
                    { minX: x - 4.6, maxX: x + 4.6, minZ: z - 1.6, maxZ: z + 1.6, name: 'pond-bridge' }
                ]
            }
        };
    }
}
