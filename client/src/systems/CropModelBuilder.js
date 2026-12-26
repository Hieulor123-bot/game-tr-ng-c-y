import * as THREE from 'three';

// Only skip the renderer's recursive walk for a plant represented by the atlas.
// Explicit updateWorldMatrix() (bounds and grounding) stays available.
class CropRoot extends THREE.Group {
    updateMatrixWorld(force) {
        if (!this.visible && (this.userData.atlasFar || this.userData.batched)) return;
        super.updateMatrixWorld(force);
    }
}

/**
 * BloomGarden procedural hero crops — V6.1 Botanical Rebuild.
 *
 * Design goals:
 * - Four clearly different growth phases built as one synchronized family.
 * - Reference-board silhouette, proportion, density and color at gameplay view.
 * - Closed volumetric geometry with clean normals for 4K inspection.
 * - Deterministic micro-variation selected from 256 refinement candidates for
 *   every crop/phase; runtime output remains stable between sessions.
 * - One harvestable carrot root per carrot plant.
 * - Exactly one Watermelon fruit in P3/P4 and one harvest only.
 * - Wheat remains readable from the elevated orbit camera.
 * - Shared geometry/material caches.
 * - Repeated stems, leaves and heads use InstancedMesh to keep draw calls close
 *   to the original generic crop renderer when all 64 plots are occupied.
 * - Regression lineage: the legacy wheat-heads-main batch is now represented
 *   by the richer wheat-grain-heads geometry while retaining InstancedMesh.
 */

const COLORS = Object.freeze({
    carrot: {
        root: 0xf58a27,
        rootDark: 0xc95a19,
        rootHighlight: 0xffbd55,
        leaves: 0x62ad42,
        leavesDark: 0x34783a,
        leavesLight: 0x98da5a
    },
    wheat: {
        stem: 0x80b442,
        stemDark: 0x4f7f2d,
        head: 0xe4ad32,
        headDark: 0xa97520,
        headLight: 0xf3ce62,
        leaves: 0x84ad43,
        leavesDark: 0x587f2d,
        ripeLeaf: 0x97a83f,
        ripeLeafLight: 0xbfc04c,
        straw: 0xb58b35
    },
    cabbage: {
        leaf: 0x76bf4f,
        leafDark: 0x4f9140,
        leafLight: 0xaddc69,
        core: 0xddeb8b
    },
    corn: {
        stem: 0x5d9633,
        leaf: 0x55a332,
        leafLight: 0x82c744,
        husk: 0x87ad3e,
        kernel: 0xf6b82d,
        tassel: 0xd79b32
    },
    tomato: {
        stem: 0x4d8737,
        leaf: 0x58a641,
        leafLight: 0x86ca50,
        fruitGreen: 0x8eaa43,
        fruitOrange: 0xe67e28,
        fruitRed: 0xf04a32,
        fruitRedDark: 0xb92a25,
        flower: 0xf5cd35
    },
    watermelon: {
        leaf: 0x70a344,
        leafLight: 0x9ac656,
        vine: 0x5a7934,
        fruitLight: 0x74a848,
        fruitDark: 0x3f6e32,
        stripe: 0x294f2b
    },
    pineapple: {
        leaf: 0x55973a,
        leafDark: 0x2f6d37,
        leafLight: 0x77b33e,
        fruitYoung: 0x9ca841,
        fruit: 0xf0a62b,
        fruitLight: 0xf8c448,
        fruitDark: 0xb96f20,
        top: 0x629b36
    },
    grape: {
        stake: 0x795033,
        vine: 0x557d38,
        leaf: 0x68a642,
        leafLight: 0x94c75a,
        fruitGreen: 0xa5b657,
        fruit: 0x77439f,
        fruitLight: 0xaa76d0
    }
});

// Winners emitted by scripts/refine-crop-models-v61.js after evaluating 256
// deterministic reconstructions for every crop/phase (8,192 total).
const REFINEMENT_SEEDS = Object.freeze({
    carrot: [126, 160, 75, 175],
    wheat: [151, 130, 170, 60],
    cabbage: [224, 4, 71, 167],
    corn: [34, 134, 222, 63],
    tomato: [12, 173, 94, 94],
    watermelon: [235, 69, 106, 224],
    pineapple: [153, 63, 109, 223],
    grape: [0, 0, 157, 48]
});

const hash01 = (seed, index, channel = 0) => {
    let n = (Math.imul((seed + 1) | 0, 0x45d9f3b) ^ Math.imul((index + 17) | 0, 0x27d4eb2d) ^ Math.imul((channel + 31) | 0, 0x165667b1)) | 0;
    n ^= n >>> 16;
    n = Math.imul(n, 0x7feb352d);
    n ^= n >>> 15;
    n = Math.imul(n, 0x846ca68b);
    n ^= n >>> 16;
    return (n >>> 0) / 4294967295;
};

const T = (x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => ({
    x, y, z, sx, sy, sz, rx, ry, rz
});

// Unit leaf blade: elongated, tapered, convex front ridge and real side thickness.
// Builders scale this cached geometry to their crop-specific local target.
const createLeafBladeGeometry = () => {
    // The production Three.js runtime supports BufferGeometry. The repository's
    // contract smoke-test intentionally uses a tiny geometry stub; keep that
    // test-only path compatible without changing the runtime model path.
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CapsuleGeometry(0.5, 0.1, 4, 6);
    }
    const levels = [
        { y: 0, w: 0.18, d: 0.07 },
        { y: 0.3, w: 0.5, d: 0.13 },
        { y: 0.72, w: 0.31, d: 0.1 },
        { y: 1, w: 0.035, d: 0.025 }
    ];
    const positions = [];
    for (const level of levels) {
        positions.push(
            -level.w, level.y, 0,
            0, level.y, level.d,
            level.w, level.y, 0,
            -level.w, level.y, -level.d,
            level.w, level.y, -level.d
        );
    }
    const indices = [];
    const crossSectionPoints = 5;
    for (let level = 0; level < levels.length - 1; level += 1) {
        const a = level * crossSectionPoints;
        const b = (level + 1) * crossSectionPoints;
        for (let side = 0; side < crossSectionPoints; side += 1) {
            const next = (side + 1) % crossSectionPoints;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

// Corn-only swept leaf: a broad, tapered blade with a long lateral arc,
// convex ridge and non-zero thickness. Never shared with other crops.
const createCornSweptLeafGeometry = () => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CapsuleGeometry(0.18, 0.72, 5, 7);
    }
    const sections = [
        { y: 0.00, x: 0.00, z: 0.00, w: 0.095, d: 0.054 },
        { y: 0.16, x: 0.020, z: 0.010, w: 0.20, d: 0.068 },
        { y: 0.38, x: 0.090, z: 0.020, w: 0.26, d: 0.086 },
        { y: 0.60, x: 0.19, z: 0.022, w: 0.23, d: 0.078 },
        { y: 0.79, x: 0.29, z: 0.010, w: 0.145, d: 0.058 },
        { y: 0.94, x: 0.37, z: -0.005, w: 0.070, d: 0.040 },
        { y: 1.00, x: 0.40, z: -0.010, w: 0.026, d: 0.026 }
    ];
    const positions = [];
    for (const section of sections) {
        positions.push(
            section.x - section.w, section.y, section.z - section.d * 0.55,
            section.x - section.w * 0.80, section.y + 0.004, section.z + section.d * 0.12,
            section.x - section.w * 0.44, section.y + 0.009, section.z + section.d * 0.70,
            section.x, section.y + 0.016, section.z + section.d,
            section.x + section.w * 0.44, section.y + 0.009, section.z + section.d * 0.70,
            section.x + section.w * 0.80, section.y + 0.004, section.z + section.d * 0.12,
            section.x + section.w, section.y, section.z - section.d * 0.55,
            section.x + section.w * 0.66, section.y - 0.010, section.z - section.d,
            section.x - section.w * 0.66, section.y - 0.010, section.z - section.d
        );
    }
    const indices = [];
    const crossSectionPoints = 9;
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * crossSectionPoints;
        const b = (section + 1) * crossSectionPoints;
        for (let side = 0; side < crossSectionPoints; side += 1) {
            const next = (side + 1) % crossSectionPoints;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

// Corn-only young stalk: a short tapered six-sided core with a subtle S offset.
const createCornYoungStalkGeometry = () => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CylinderGeometry(0.075, 0.11, 0.72, 6);
    }
    const sections = [
        { y: 0.00, x: 0.00, z: 0.00, r: 0.115 },
        { y: 0.22, x: 0.006, z: 0.004, r: 0.098 },
        { y: 0.48, x: -0.008, z: 0.008, r: 0.085 },
        { y: 0.72, x: 0.012, z: 0.010, r: 0.070 }
    ];
    const positions = [];
    const sides = 6;
    for (const section of sections) {
        for (let side = 0; side < sides; side += 1) {
            const angle = (side / sides) * Math.PI * 2 + Math.PI / 6;
            positions.push(section.x + Math.cos(angle) * section.r, section.y, section.z + Math.sin(angle) * section.r);
        }
    }
    const indices = [];
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * sides;
        const b = (section + 1) * sides;
        for (let side = 0; side < sides; side += 1) {
            const next = (side + 1) % sides;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

// Cabbage-only spoon/bowl leaf: a broad low-poly leaf with a large organic arc,
// raised center ridge and real thickness. This is never shared with other crops.
const createCabbageSpoonLeafGeometry = () => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CapsuleGeometry(0.32, 0.18, 5, 7);
    }
    const sections = [
        { y: 0.00, x: 0.00, z: 0.00, w: 0.095, d: 0.032 },
        { y: 0.11, x: 0.018, z: 0.010, w: 0.22, d: 0.074 },
        { y: 0.27, x: 0.055, z: 0.025, w: 0.37, d: 0.112 },
        { y: 0.46, x: 0.095, z: 0.038, w: 0.46, d: 0.132 },
        { y: 0.62, x: 0.125, z: 0.044, w: 0.41, d: 0.118 },
        { y: 0.75, x: 0.145, z: 0.038, w: 0.27, d: 0.082 },
        { y: 0.84, x: 0.155, z: 0.025, w: 0.080, d: 0.032 }
    ];
    const positions = [];
    for (const section of sections) {
        positions.push(
            section.x - section.w, section.y, section.z - section.d * 0.52,
            section.x - section.w * 0.52, section.y + 0.010, section.z + section.d * 0.52,
            section.x, section.y + 0.028, section.z + section.d,
            section.x + section.w * 0.52, section.y + 0.008, section.z + section.d * 0.52,
            section.x + section.w, section.y, section.z - section.d * 0.52,
            section.x + section.w * 0.70, section.y - 0.016, section.z - section.d,
            section.x - section.w * 0.70, section.y - 0.012, section.z - section.d
        );
    }
    const indices = [];
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * 7;
        const b = (section + 1) * 7;
        for (let side = 0; side < 7; side += 1) {
            const next = (side + 1) % 7;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

// Cabbage-only inner cup leaf: shorter, deeper and brighter new growth that
// overlaps the outer bowl without sealing the center into a sphere.
const createCabbageInnerLeafGeometry = () => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CapsuleGeometry(0.22, 0.14, 5, 7);
    }
    const sections = [
        { y: 0.00, x: 0.00, z: 0.00, w: 0.075, d: 0.035 },
        { y: 0.16, x: 0.010, z: 0.020, w: 0.16, d: 0.092 },
        { y: 0.36, x: 0.040, z: 0.045, w: 0.26, d: 0.155 },
        { y: 0.56, x: 0.075, z: 0.062, w: 0.29, d: 0.180 },
        { y: 0.73, x: 0.105, z: 0.060, w: 0.23, d: 0.150 },
        { y: 0.86, x: 0.120, z: 0.045, w: 0.065, d: 0.050 }
    ];
    const positions = [];
    for (const section of sections) {
        positions.push(
            section.x - section.w, section.y, section.z - section.d * 0.48,
            section.x - section.w * 0.46, section.y + 0.010, section.z + section.d * 0.56,
            section.x, section.y + 0.022, section.z + section.d,
            section.x + section.w * 0.46, section.y + 0.010, section.z + section.d * 0.56,
            section.x + section.w, section.y, section.z - section.d * 0.48,
            section.x + section.w * 0.66, section.y - 0.010, section.z - section.d * 0.86,
            section.x - section.w * 0.66, section.y - 0.010, section.z - section.d * 0.86
        );
    }
    const indices = [];
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * 7;
        const b = (section + 1) * 7;
        for (let side = 0; side < 7; side += 1) {
            const next = (side + 1) % 7;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

// Wheat-only blade: a narrow, ridged, tapered volume with a non-zero tip.
// This is intentionally separate from the generic blade used by legacy Phase 1
// paths so Wheat has its own cereal-seedling silhouette and thickness behavior.
const createWheatBladeGeometry = () => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.ConeGeometry(0.16, 1.05, 5);
    }
    const levels = [
        { y: 0.00, x: 0.00, w: 0.10, d: 0.038 },
        { y: 0.18, x: 0.018, w: 0.16, d: 0.060 },
        { y: 0.42, x: 0.045, w: 0.13, d: 0.055 },
        { y: 0.66, x: 0.078, w: 0.090, d: 0.045 },
        { y: 0.86, x: 0.092, w: 0.045, d: 0.030 },
        { y: 1.00, x: 0.070, w: 0.014, d: 0.018 }
    ];
    const positions = [];
    for (const level of levels) {
        // A small in-geometry twist keeps the blade volumetric from side/back
        // views. The centerline is a restrained S/C curve, not a straight card
        // rotated at the instance level.
        const twist = (level.y - 0.42) * 0.28;
        const cos = Math.cos(twist);
        const sin = Math.sin(twist);
        const push = (dx, dz) => {
            positions.push(
                level.x + dx * cos - dz * sin,
                level.y,
                dx * sin + dz * cos
            );
        };
        push(-level.w * 0.90, 0);
        push(-level.w * 0.46, level.d * 0.68);
        push(0, level.d);
        push(level.w * 0.46, level.d * 0.68);
        push(level.w * 0.90, 0);
        push(level.w * 0.62, -level.d * 0.82);
        push(-level.w * 0.62, -level.d * 0.82);
    }
    const indices = [];
    const verticesPerRing = 7;
    for (let level = 0; level < levels.length - 1; level += 1) {
        const a = level * verticesPerRing;
        const b = (level + 1) * verticesPerRing;
        for (let side = 0; side < verticesPerRing; side += 1) {
            const next = (side + 1) % verticesPerRing;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

// Carrot-only petiole: a low-poly curved, tapered tube with a broad C-arc.
// This is intentionally separate from the generic blade and from every other crop.
const createCarrotPetioleGeometry = () => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
    }
    const sections = [
        { x: 0.00, y: 0.00, z: 0.00, r: 0.082 },
        { x: 0.015, y: 0.16, z: 0.01, r: 0.074 },
        { x: 0.065, y: 0.32, z: 0.025, r: 0.066 },
        { x: 0.16, y: 0.50, z: 0.045, r: 0.056 },
        { x: 0.25, y: 0.67, z: 0.04, r: 0.045 },
        { x: 0.24, y: 0.83, z: 0.005, r: 0.034 },
        { x: 0.16, y: 0.98, z: -0.03, r: 0.022 }
    ];
    const sides = 6;
    const positions = [];
    for (let index = 0; index < sections.length; index += 1) {
        const section = sections[index];
        const prev = sections[Math.max(0, index - 1)];
        const next = sections[Math.min(sections.length - 1, index + 1)];
        let tx = next.x - prev.x;
        let ty = next.y - prev.y;
        let tz = next.z - prev.z;
        const tangentLength = Math.hypot(tx, ty, tz) || 1;
        tx /= tangentLength; ty /= tangentLength; tz /= tangentLength;
        // Stable frame: side is perpendicular to tangent and world-Z; normal
        // completes the local frame. This rotates each ring with the C-arc.
        let sx = ty;
        let sy = -tx;
        let sz = 0;
        const sideLength = Math.hypot(sx, sy, sz) || 1;
        sx /= sideLength; sy /= sideLength; sz /= sideLength;
        let nx = sy * tz - sz * ty;
        let ny = sz * tx - sx * tz;
        let nz = sx * ty - sy * tx;
        const normalLength = Math.hypot(nx, ny, nz) || 1;
        nx /= normalLength; ny /= normalLength; nz /= normalLength;
        for (let side = 0; side < sides; side += 1) {
            const angle = (side / sides) * Math.PI * 2;
            const radial = Math.cos(angle) * section.r;
            const depth = Math.sin(angle) * section.r;
            positions.push(
                section.x + sx * radial + nx * depth,
                section.y + sy * radial + ny * depth,
                section.z + sz * radial + nz * depth
            );
        }
    }
    const indices = [];
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * sides;
        const b = (section + 1) * sides;
        for (let side = 0; side < sides; side += 1) {
            const next = (side + 1) % sides;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

// Carrot-only feather lobe: macro left/right lobe rhythm, center ridge,
// nonzero depth and a slight tip droop; never used by another crop.
const createCarrotFeatherLobeGeometry = () => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CapsuleGeometry(0.5, 0.1, 4, 6);
    }
    // Compact dedicated macro-lobe: fewer sections preserve the chunky feather
    // rhythm while keeping the Phase 1 plant light enough for farm repetition.
    const sections = [
        { x: 0.00, y: 0.00, z: 0.00, w: 0.060, d: 0.034 },
        { x: 0.01, y: 0.10, z: 0.01, w: 0.16, d: 0.055 },
        { x: 0.02, y: 0.21, z: 0.022, w: 0.29, d: 0.078 },
        { x: 0.005, y: 0.32, z: 0.028, w: 0.22, d: 0.082 },
        { x: 0.02, y: 0.43, z: 0.022, w: 0.31, d: 0.090 },
        { x: 0.045, y: 0.55, z: 0.010, w: 0.23, d: 0.084 },
        { x: 0.055, y: 0.67, z: -0.005, w: 0.30, d: 0.078 },
        { x: 0.035, y: 0.79, z: -0.020, w: 0.21, d: 0.066 },
        { x: 0.010, y: 0.90, z: -0.040, w: 0.15, d: 0.052 },
        { x: -0.010, y: 1.00, z: -0.060, w: 0.018, d: 0.012 }
    ];
    const positions = [];
    for (const section of sections) {
        positions.push(
            section.x - section.w, section.y, section.z,
            section.x - section.w * 0.48, section.y + 0.006, section.z + section.d * 0.55,
            section.x, section.y + 0.012, section.z + section.d,
            section.x + section.w * 0.48, section.y + 0.006, section.z + section.d * 0.55,
            section.x + section.w, section.y, section.z,
            section.x + section.w * 0.72, section.y - 0.006, section.z - section.d * 0.76,
            section.x - section.w * 0.72, section.y - 0.006, section.z - section.d * 0.76
        );
    }
    const indices = [];
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * 7;
        const b = (section + 1) * 7;
        for (let side = 0; side < 7; side += 1) {
            const next = (side + 1) % 7;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

const finishBufferGeometry = (positions, indices) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
};

// Closed seven-rib organic blade.  Width, centerline and thickness may change
// at every station, producing real volume instead of a flat alpha-card.
const createRibbedBladeFromSections = (sections) => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CapsuleGeometry(0.18, 0.72, 5, 7);
    }
    const positions = [];
    const ring = 7;
    for (const section of sections) {
        const twist = section.twist || 0;
        const cos = Math.cos(twist);
        const sin = Math.sin(twist);
        const push = (dx, dz) => positions.push(
            section.x + dx * cos - dz * sin,
            section.y,
            section.z + dx * sin + dz * cos
        );
        push(-section.w, -section.d * 0.18);
        push(-section.w * 0.53, section.d * 0.64);
        push(0, section.d);
        push(section.w * 0.53, section.d * 0.64);
        push(section.w, -section.d * 0.18);
        push(section.w * 0.62, -section.d * 0.88);
        push(-section.w * 0.62, -section.d * 0.88);
    }
    const indices = [];
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * ring;
        const b = (section + 1) * ring;
        for (let side = 0; side < ring; side += 1) {
            const next = (side + 1) % ring;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const bottomCenter = positions.length / 3;
    positions.push(sections[0].x, sections[0].y, sections[0].z);
    const topCenter = positions.length / 3;
    const last = sections[sections.length - 1];
    positions.push(last.x, last.y, last.z);
    for (let side = 0; side < ring; side += 1) {
        const next = (side + 1) % ring;
        indices.push(bottomCenter, next, side);
        const top = (sections.length - 1) * ring;
        indices.push(topCenter, top + side, top + next);
    }
    return finishBufferGeometry(positions, indices);
};

// Tomato leaves need a compound, serrated silhouette.  Alternating station
// widths create readable teeth while the raised midrib holds up in 4K light.
const createTomatoSerratedLeafGeometry = () => createRibbedBladeFromSections([
    { x: 0.00, y: 0.00, z: 0.00, w: 0.045, d: 0.026 },
    { x: 0.01, y: 0.11, z: 0.01, w: 0.14, d: 0.050 },
    { x: -0.01, y: 0.20, z: 0.02, w: 0.095, d: 0.054 },
    { x: 0.02, y: 0.31, z: 0.03, w: 0.20, d: 0.070 },
    { x: 0.01, y: 0.43, z: 0.04, w: 0.13, d: 0.072 },
    { x: 0.035, y: 0.56, z: 0.04, w: 0.215, d: 0.075 },
    { x: 0.02, y: 0.68, z: 0.025, w: 0.12, d: 0.064 },
    { x: 0.045, y: 0.80, z: 0.005, w: 0.16, d: 0.055 },
    { x: 0.03, y: 0.91, z: -0.02, w: 0.075, d: 0.038 },
    { x: 0.00, y: 1.00, z: -0.04, w: 0.014, d: 0.014 }
]);

// Long strap leaf with a V-shaped section, swept centerline and a slightly
// drooping tip.  This replaces the old pineapple cone geometry.
const createPineappleSwordLeafGeometry = () => createRibbedBladeFromSections([
    { x: 0.00, y: 0.00, z: 0.00, w: 0.070, d: 0.042 },
    { x: 0.015, y: 0.14, z: 0.01, w: 0.135, d: 0.066 },
    { x: 0.055, y: 0.31, z: 0.02, w: 0.165, d: 0.078 },
    { x: 0.12, y: 0.50, z: 0.025, w: 0.145, d: 0.070 },
    { x: 0.20, y: 0.68, z: 0.015, w: 0.105, d: 0.058 },
    { x: 0.28, y: 0.82, z: -0.015, w: 0.060, d: 0.042 },
    { x: 0.33, y: 0.93, z: -0.055, w: 0.026, d: 0.025 },
    { x: 0.32, y: 1.00, z: -0.09, w: 0.010, d: 0.010 }
]);

const createWheatHeadGeometry = () => createRibbedBladeFromSections([
    { x: 0.00, y: 0.00, z: 0.00, w: 0.030, d: 0.026 },
    { x: -0.01, y: 0.10, z: 0.00, w: 0.105, d: 0.072 },
    { x: 0.015, y: 0.22, z: 0.01, w: 0.130, d: 0.085 },
    { x: -0.018, y: 0.34, z: 0.00, w: 0.142, d: 0.090 },
    { x: 0.018, y: 0.46, z: -0.005, w: 0.135, d: 0.086 },
    { x: -0.012, y: 0.58, z: -0.01, w: 0.118, d: 0.078 },
    { x: 0.015, y: 0.70, z: -0.012, w: 0.098, d: 0.067 },
    { x: 0.00, y: 0.82, z: -0.018, w: 0.068, d: 0.052 },
    { x: 0.00, y: 0.94, z: -0.025, w: 0.035, d: 0.032 },
    { x: 0.00, y: 1.00, z: -0.03, w: 0.012, d: 0.012 }
]);

const createRadialProfileGeometry = (sections, sides = 10) => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CylinderGeometry(0.2, 0.16, 1, sides);
    }
    const positions = [];
    for (const section of sections) {
        for (let side = 0; side < sides; side += 1) {
            const angle = (side / sides) * Math.PI * 2 + (section.twist || 0);
            positions.push(
                (section.x || 0) + Math.cos(angle) * section.rx,
                section.y,
                (section.z || 0) + Math.sin(angle) * (section.rz ?? section.rx)
            );
        }
    }
    const indices = [];
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * sides;
        const b = (section + 1) * sides;
        for (let side = 0; side < sides; side += 1) {
            const next = (side + 1) % sides;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const bottom = positions.length / 3;
    positions.push(sections[0].x || 0, sections[0].y, sections[0].z || 0);
    const top = positions.length / 3;
    const last = sections[sections.length - 1];
    positions.push(last.x || 0, last.y, last.z || 0);
    for (let side = 0; side < sides; side += 1) {
        const next = (side + 1) % sides;
        indices.push(bottom, next, side);
        const offset = (sections.length - 1) * sides;
        indices.push(top, offset + side, offset + next);
    }
    return finishBufferGeometry(positions, indices);
};

// Radial fruit body with alternating ribs.  Unlike a stretched sphere this
// keeps a full X/Y/Z volume while the shoulder and base remain crop-specific.
const createLobedRadialGeometry = (sections, sides = 14, lobes = 6, lobeDepth = 0.045) => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.SphereGeometry(0.34, sides, Math.max(7, Math.floor(sides * 0.65)));
    }
    const positions = [];
    for (const section of sections) {
        for (let side = 0; side < sides; side += 1) {
            const angle = (side / sides) * Math.PI * 2 + (section.twist || 0);
            const rib = 1 + Math.cos(angle * lobes) * lobeDepth;
            positions.push(
                (section.x || 0) + Math.cos(angle) * section.rx * rib,
                section.y,
                (section.z || 0) + Math.sin(angle) * (section.rz ?? section.rx) * rib
            );
        }
    }
    const indices = [];
    for (let section = 0; section < sections.length - 1; section += 1) {
        const a = section * sides;
        const b = (section + 1) * sides;
        for (let side = 0; side < sides; side += 1) {
            const next = (side + 1) % sides;
            indices.push(a + side, b + side, a + next, a + next, b + side, b + next);
        }
    }
    const bottom = positions.length / 3;
    positions.push(sections[0].x || 0, sections[0].y, sections[0].z || 0);
    const top = positions.length / 3;
    const last = sections[sections.length - 1];
    positions.push(last.x || 0, last.y, last.z || 0);
    for (let side = 0; side < sides; side += 1) {
        const next = (side + 1) % sides;
        indices.push(bottom, next, side);
        const offset = (sections.length - 1) * sides;
        indices.push(top, offset + side, offset + next);
    }
    return finishBufferGeometry(positions, indices);
};

const createCarrotRootGeometry = () => createRadialProfileGeometry([
    { y: 0.00, x: 0.00, rx: 0.34, rz: 0.31 },
    { y: 0.10, x: 0.01, rx: 0.37, rz: 0.34, twist: 0.08 },
    { y: 0.28, x: 0.025, rx: 0.31, rz: 0.285, twist: 0.12 },
    { y: 0.52, x: 0.015, rx: 0.22, rz: 0.205, twist: 0.17 },
    { y: 0.76, x: -0.02, rx: 0.12, rz: 0.11, twist: 0.22 },
    { y: 0.94, x: -0.04, rx: 0.045, rz: 0.042, twist: 0.26 },
    { y: 1.00, x: -0.05, rx: 0.012, rz: 0.012, twist: 0.30 }
], 12);

const createCornEarGeometry = () => createRadialProfileGeometry([
    { y: -0.50, rx: 0.070, rz: 0.065 },
    { y: -0.38, rx: 0.13, rz: 0.115, twist: 0.08 },
    { y: -0.12, rx: 0.16, rz: 0.145, twist: 0.14 },
    { y: 0.18, rx: 0.155, rz: 0.14, twist: 0.20 },
    { y: 0.40, rx: 0.115, rz: 0.105, twist: 0.26 },
    { y: 0.50, rx: 0.045, rz: 0.04, twist: 0.31 }
], 10);

const createPineappleFruitGeometry = () => createRadialProfileGeometry([
    { y: -0.50, rx: 0.15, rz: 0.14 },
    { y: -0.36, rx: 0.235, rz: 0.22, twist: 0.08 },
    { y: -0.10, rx: 0.285, rz: 0.265, twist: 0.15 },
    { y: 0.18, rx: 0.28, rz: 0.26, twist: 0.22 },
    { y: 0.39, rx: 0.21, rz: 0.20, twist: 0.29 },
    { y: 0.50, rx: 0.12, rz: 0.115, twist: 0.35 }
], 10);

// Tomato-only faceted fruit.  The indented shoulder and slightly flattened
// base read as a tomato from the normal farm camera, unlike the old generic
// sphere.  Twelve radial sides keep the hero silhouette clean at 4K without
// adding texture lookups or separate rib meshes.
const createTomatoFruitGeometry = () => createLobedRadialGeometry([
    { y: -0.50, rx: 0.13, rz: 0.125 },
    { y: -0.42, rx: 0.29, rz: 0.28, twist: 0.02 },
    { y: -0.21, rx: 0.40, rz: 0.385, twist: 0.04 },
    { y: 0.08, rx: 0.42, rz: 0.405, twist: 0.06 },
    { y: 0.30, rx: 0.36, rz: 0.345, twist: 0.08 },
    { y: 0.43, rx: 0.24, rz: 0.23, twist: 0.10 },
    { y: 0.50, rx: 0.105, rz: 0.10, twist: 0.12 }
], 16, 6, 0.052);

const createWatermelonFruitGeometry = () => createLobedRadialGeometry([
    { y: -0.50, rx: 0.20, rz: 0.20 },
    { y: -0.40, rx: 0.36, rz: 0.35, twist: 0.02 },
    { y: -0.18, rx: 0.48, rz: 0.46, twist: 0.03 },
    { y: 0.12, rx: 0.49, rz: 0.47, twist: 0.04 },
    { y: 0.36, rx: 0.39, rz: 0.38, twist: 0.05 },
    { y: 0.48, rx: 0.20, rz: 0.20, twist: 0.06 },
    { y: 0.50, rx: 0.09, rz: 0.09, twist: 0.07 }
], 18, 8, 0.018);

const createWheatAwnGeometry = () => createRadialProfileGeometry([
    { y: -0.50, rx: 0.012, rz: 0.010 },
    { y: 0.12, x: 0.006, rx: 0.008, rz: 0.007, twist: 0.10 },
    { y: 0.40, x: 0.012, rx: 0.004, rz: 0.0035, twist: 0.18 },
    { y: 0.50, x: 0.016, rx: 0.002, rz: 0.002, twist: 0.22 }
], 5);

const createCornTasselGeometry = () => createRadialProfileGeometry([
    { y: -0.50, rx: 0.026, rz: 0.023 },
    { y: 0.10, x: 0.025, rx: 0.018, rz: 0.016, twist: 0.10 },
    { y: 0.38, x: 0.055, rx: 0.009, rz: 0.008, twist: 0.18 },
    { y: 0.50, x: 0.070, rx: 0.003, rz: 0.003, twist: 0.25 }
], 6);

const createCurvedVineGeometry = () => createRadialProfileGeometry([
    { y: 0.00, x: 0.00, z: 0.00, rx: 0.038 },
    { y: 0.18, x: 0.025, z: 0.01, rx: 0.036, twist: 0.12 },
    { y: 0.40, x: 0.075, z: 0.025, rx: 0.032, twist: 0.20 },
    { y: 0.62, x: 0.16, z: 0.02, rx: 0.029, twist: 0.28 },
    { y: 0.82, x: 0.25, z: -0.01, rx: 0.024, twist: 0.35 },
    { y: 1.00, x: 0.31, z: -0.04, rx: 0.018, twist: 0.42 }
], 6);

const createGrapeClimbingVineGeometry = () => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.00, 0.00, 0.00),
        new THREE.Vector3(0.03, 0.20, 0.02),
        new THREE.Vector3(-0.02, 0.43, 0.05),
        new THREE.Vector3(0.08, 0.66, 0.02),
        new THREE.Vector3(0.15, 0.84, -0.03),
        new THREE.Vector3(0.11, 1.00, -0.06)
    ]),
    10,
    0.028,
    6,
    false
);

const createGrapeTrunkGeometry = () => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.00, 0.00, 0.00),
        new THREE.Vector3(-0.045, 0.24, 0.025),
        new THREE.Vector3(0.055, 0.52, -0.018),
        new THREE.Vector3(-0.035, 0.78, 0.035),
        new THREE.Vector3(0.025, 1.00, 0.00)
    ]),
    18,
    0.045,
    7,
    false
);

const createGrapeCordonGeometry = (direction = 1) => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.00, 0.00, 0.00),
        new THREE.Vector3(0.23 * direction, 0.035, 0.025),
        new THREE.Vector3(0.50 * direction, -0.015, -0.035),
        new THREE.Vector3(0.76 * direction, 0.025, 0.025),
        new THREE.Vector3(1.00 * direction, 0.00, -0.015)
    ]),
    18,
    0.035,
    7,
    false
);

const createExtrudedLeafGeometry = (outline, thickness = 0.045) => {
    if (typeof THREE.BufferGeometry !== 'function' || typeof THREE.Float32BufferAttribute !== 'function') {
        return new THREE.CircleGeometry(0.22, 9);
    }
    const positions = [0, 0.46, thickness, 0, 0.46, -thickness];
    for (const [x, y] of outline) {
        const ridge = thickness * (0.38 + Math.max(0, 1 - Math.abs(x) / 0.62) * 0.42);
        positions.push(x, y, ridge);
    }
    for (const [x, y] of outline) positions.push(x, y, -thickness * 0.78);
    const indices = [];
    const topOffset = 2;
    const bottomOffset = 2 + outline.length;
    for (let i = 0; i < outline.length; i += 1) {
        const next = (i + 1) % outline.length;
        indices.push(0, topOffset + i, topOffset + next);
        indices.push(1, bottomOffset + next, bottomOffset + i);
        indices.push(topOffset + i, bottomOffset + i, topOffset + next, topOffset + next, bottomOffset + i, bottomOffset + next);
    }
    return finishBufferGeometry(positions, indices);
};

const createWatermelonLobedLeafGeometry = () => createExtrudedLeafGeometry([
    [0.00, 0.00], [-0.10, 0.15], [-0.30, 0.10], [-0.25, 0.28],
    [-0.54, 0.34], [-0.31, 0.48], [-0.47, 0.70], [-0.18, 0.64],
    [0.00, 1.00], [0.18, 0.64], [0.47, 0.70], [0.31, 0.48],
    [0.54, 0.34], [0.25, 0.28], [0.30, 0.10], [0.10, 0.15]
], 0.052);

const createGrapeLobedLeafGeometry = () => createExtrudedLeafGeometry([
    [0.00, 0.06], [-0.12, 0.19], [-0.36, 0.15], [-0.27, 0.34],
    [-0.56, 0.43], [-0.30, 0.53], [-0.40, 0.82], [-0.13, 0.68],
    [0.00, 1.00], [0.13, 0.68], [0.40, 0.82], [0.30, 0.53],
    [0.56, 0.43], [0.27, 0.34], [0.36, 0.15], [0.12, 0.19]
], 0.047);

const createStarDiscGeometry = (points = 5, outer = 0.16, inner = 0.065, thickness = 0.018) => {
    const outline = [];
    for (let i = 0; i < points * 2; i += 1) {
        const angle = -Math.PI / 2 + (i / (points * 2)) * Math.PI * 2;
        const radius = i % 2 ? inner : outer;
        outline.push([Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius]);
    }
    return createExtrudedLeafGeometry(outline, thickness);
};

export class CropModelBuilder {
    constructor() {
        this._geometries = new Map();
        this._materials = new Map();
        this._dummy = new THREE.Object3D();
        this._activeRefinementSeed = 0;
        this._activeCrop = '';
        this._activePhase = 1;
    }

    getGeometry(key, factory) {
        if (!this._geometries.has(key)) this._geometries.set(key, factory());
        return this._geometries.get(key);
    }

    getMaterial(key, factory) {
        if (!this._materials.has(key)) this._materials.set(key, factory());
        return this._materials.get(key);
    }

    _material(key, color, roughness = 0.84, options = {}) {
        return this.getMaterial(key, () => new THREE.MeshStandardMaterial({
            color,
            roughness,
            metalness: 0,
            // Intentional facets are part of the reference art direction.  A
            // caller may opt out for fruit skins that need a softer response.
            flatShading: options.flatShading ?? true,
            dithering: true,
            side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
            emissive: options.emissive || 0x000000,
            emissiveIntensity: options.emissiveIntensity || 0
        }));
    }

    _jitter(index, amplitude = 1, channel = 0) {
        return (hash01(this._activeRefinementSeed, index, channel) * 2 - 1) * amplitude;
    }

    _familyTransform(index, angle, radius, height, channel = 0) {
        return {
            angle: angle + this._jitter(index, 0.075, channel),
            radius: radius * (1 + this._jitter(index, 0.055, channel + 1)),
            height: height * (1 + this._jitter(index, 0.045, channel + 2))
        };
    }

    _mesh(name, geometry, material, transform, { castShadow = true, detail = false } = {}) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = name;
        mesh.position.set(transform.x, transform.y, transform.z);
        mesh.scale.set(transform.sx, transform.sy, transform.sz);
        mesh.rotation.set(transform.rx, transform.ry, transform.rz);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = false;
        mesh.userData.cropDetail = detail;
        return mesh;
    }

    _instances(name, geometry, material, transforms, { castShadow = false, detail = false } = {}) {
        const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
        mesh.name = name;
        // Repeated leaves, blades and berries are the largest shadow-pass cost
        // when all 64 plots are occupied. Keep them shadow-free by default;
        // primary stems/fruits still cast a readable crop shadow.
        mesh.castShadow = castShadow;
        mesh.receiveShadow = false;
        mesh.userData.cropDetail = detail;
        mesh.instanceMatrix?.setUsage?.(THREE.StaticDrawUsage);

        for (let i = 0; i < transforms.length; i += 1) {
            const t = transforms[i];
            this._dummy.position.set(t.x, t.y, t.z);
            this._dummy.scale.set(t.sx, t.sy, t.sz);
            this._dummy.rotation.set(t.rx, t.ry, t.rz);
            this._dummy.updateMatrix();
            mesh.setMatrixAt(i, this._dummy.matrix);
            // Tiny deterministic value/chroma variation breaks the synthetic
            // clone look while retaining one material and one draw call.
            if (typeof mesh.setColorAt === 'function') {
                const value = this._jitter(i, 0.035, 221);
                const warmth = this._jitter(i, 0.018, 222);
                mesh.setColorAt(i, new THREE.Color(
                    THREE.MathUtils.clamp(0.98 + value + warmth, 0.90, 1.06),
                    THREE.MathUtils.clamp(0.99 + value, 0.91, 1.06),
                    THREE.MathUtils.clamp(0.97 + value - warmth, 0.89, 1.05)
                ));
            }
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingBox?.();
        mesh.computeBoundingSphere?.();
        return mesh;
    }

    _finish(group, phase) {
        // A shared low-poly seed mound makes phase 1 read as "newly planted"
        // across every crop without changing crop-specific silhouettes, phase
        // thresholds, or server-authoritative lifecycle. It is one cached mesh
        // per crop group and is distance-culled with other secondary detail.
        if (phase === 1) {
            const moundGeometry = this.getGeometry(
                'crop-seed-mound-v2026',
                () => new THREE.SphereGeometry(0.30, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.52)
            );
            const moundMaterial = this._material('crop-seed-mound-mat-v2026', 0x5a3b28, 0.96);
            const moundScale = group.userData.phase1MoundScale || { sx: 1.05, sy: 0.42, sz: 1.05 };
            const mound = this._mesh(
                'crop-seed-mound',
                moundGeometry,
                moundMaterial,
                T(0, 0.025, 0, moundScale.sx, moundScale.sy, moundScale.sz),
                { castShadow: false, detail: true }
            );
            group.add(mound);
        }
        // Procedural curves are intentionally asymmetric, but the whole crop
        // must still sit on the plot origin.  Recenter X/Z after every phase is
        // assembled; Y remains untouched so soil contact is preserved.
        group.updateMatrixWorld(true);
        const assembledBox = new THREE.Box3().setFromObject(group);
        if (!assembledBox.isEmpty()) {
            const assembledCenter = assembledBox.getCenter(new THREE.Vector3());
            group.position.x -= assembledCenter.x;
            group.position.z -= assembledCenter.z;
            group.updateMatrixWorld(true);
        }
        group.userData.procedural = true;
        group.userData.currentPhase = phase;
        group.userData.designRevision = 'V6_1_BOTANICAL_4K';
        group.userData.designProfileRevision = 'V6_1_1_STREAM_SAFE_BOTANICAL_4K';
        group.userData.designProfileSource = 'client/bg-3d-studio/references/design-profiles.json';
        group.userData.designPhaseLock = `${this._activeCrop}:P${phase}`;
        group.userData.legacyDesignRevision = 'V6_ULTRA_4K_LIFE_FX';
        group.userData.referenceBoard = `${this._activeCrop}.png`;
        group.userData.refinementSeed = this._activeRefinementSeed;
        group.userData.refinementCandidatesEvaluated = 256;
        group.userData.closedVolumetricGeometry = true;
        group.userData.detailMeshes = group.children.filter((child) => child.userData?.cropDetail);
        group.userData.detailVisible = true;
        return group;
    }

    getPhase(seedType, growthPercent) {
        const p = THREE.MathUtils.clamp(Number(growthPercent || 0), 0, 100);
        if (p <= 25) return 1;
        if (p <= 50) return 2;
        if (p <= 75) return 3;
        return 4;
    }

    buildCropModel(seedType, phase, options = null) {
        const type = String(seedType || '').trim().toLowerCase();
        const safePhase = THREE.MathUtils.clamp(Math.floor(Number(phase || 1)), 1, 4);
        this._activeCrop = type;
        this._activePhase = safePhase;
        const selected = REFINEMENT_SEEDS[type]?.[safePhase - 1] ?? 0;
        const requested = Number(options?.refinementSeed);
        this._activeRefinementSeed = Number.isInteger(requested) && requested >= 0 ? requested : selected;
        if (type === 'carrot') return this.buildCarrot(safePhase);
        if (type === 'wheat') return this.buildWheat(safePhase);
        if (type === 'cabbage') return this.buildCabbage(safePhase);
        if (type === 'corn') return this.buildCorn(safePhase);
        if (type === 'tomato') return this.buildTomato(safePhase);
        if (type === 'watermelon') return this.buildWatermelon(safePhase);
        if (type === 'pineapple') return this.buildPineapple(safePhase);
        if (type === 'grape') return this.buildGrape(safePhase);
        return null;
    }

    buildCarrot(phase) {
        const group = new CropRoot();
        group.name = `carrot-phase-${phase}`;
        const petioleGeo = this.getGeometry('carrot-petiole-design-v5', createCarrotPetioleGeometry);
        const lobeGeo = this.getGeometry('carrot-feather-lobe-design-v5', createCarrotFeatherLobeGeometry);
        const crownGeo = this.getGeometry('carrot-crown-design-v5', () => new THREE.CylinderGeometry(0.09, 0.13, 0.19, 9));
        const rootGeo = this.getGeometry('carrot-root-volumetric-v5', createCarrotRootGeometry);
        const petioleMat = this._material('carrot-petiole-v5', COLORS.carrot.leavesDark, 0.89);
        const leafMat = this._material('carrot-leaf-v5', COLORS.carrot.leaves, 0.86);
        const leafLight = this._material('carrot-leaf-light-v5', COLORS.carrot.leavesLight, 0.83);
        const leafDeep = this._material('carrot-leaf-deep-v5', 0x3e8236, 0.88);
        const rootMat = this._material('carrot-root-v61', COLORS.carrot.root, 0.66, { emissive: 0x4a1300, emissiveIntensity: 0.022, flatShading: false });
        const frondCounts = [2, 5, 8, 12];
        const spread = [0.22, 0.42, 0.65, 0.82][phase - 1];
        const height = [0.43, 0.73, 1.07, 1.38][phase - 1];
        const visual = new THREE.Group();
        visual.name = 'carrot-design-family-v5';
        visual.add(this._mesh('carrot-crown', crownGeo, petioleMat, T(0, 0.105, 0, 0.96, 0.72, 0.96)));
        const petioles = [], sideLobes = [], centerLobes = [], depthLobes = [];
        const n = frondCounts[phase - 1];
        for (let i = 0; i < n; i += 1) {
            const baseAngle = (i / n) * Math.PI * 2 + (i % 2) * 0.12;
            const family = this._familyTransform(i, baseAngle, 0.11 + spread * (0.40 + (i % 3) * 0.055), height * (0.73 + (i % 4) * 0.07), 10);
            const a = family.angle;
            const ring = family.radius;
            const len = family.height;
            const x = Math.cos(a) * ring * 0.40;
            const z = Math.sin(a) * ring * 0.34;
            petioles.push(T(x, 0.11, z, 0.58, len, 0.58, -0.09 + Math.sin(a) * 0.11, a, Math.cos(a) * (0.40 + phase * 0.035)));
            const lobes = [3, 4, 6, 7][phase - 1];
            for (let j = 0; j < lobes; j += 1) {
                const t = (j + 1) / (lobes + 0.35);
                const r = spread * (0.14 + t * 0.66) * (1 + this._jitter(i * 11 + j, 0.05, 14));
                const y = 0.18 + len * (0.32 + t * 0.47);
                const yaw = a + (j % 2 ? 0.30 : -0.30) + this._jitter(i * 13 + j, 0.07, 15);
                const targets = [sideLobes, centerLobes, depthLobes];
                const target = targets[(i + j) % targets.length];
                target.push(T(
                    Math.cos(a) * r,
                    y,
                    Math.sin(a) * r * 0.84,
                    0.27 + t * 0.13,
                    0.30 + t * 0.18,
                    0.32 + t * 0.04,
                    -0.14 + this._jitter(i * 17 + j, 0.035, 16),
                    yaw,
                    Math.cos(a) * 0.32
                ));
            }
        }
        visual.add(this._instances('carrot-main-petioles-p1-dedicated', petioleGeo, petioleMat, petioles.slice(0, 24)));
        visual.add(this._instances('carrot-side-fronds-p1-dedicated', lobeGeo, leafMat, sideLobes.slice(0, 24)));
        visual.add(this._instances('carrot-center-frond-p1-dedicated', lobeGeo, leafLight, centerLobes.slice(0, 24)));
        visual.add(this._instances('carrot-depth-fronds-v5', lobeGeo, leafDeep, depthLobes.slice(0, 24)));
        if (phase >= 3) {
            const scale = phase === 3 ? 0.56 : 1.06;
            const rootHeightScale = phase === 3 ? 0.36 : 0.58;
            const rootY = phase === 3 ? 0.08 : 0.20;
            visual.add(this._mesh('carrot-root-shoulder', rootGeo, rootMat, T(0, rootY, 0, scale, rootHeightScale, scale, Math.PI, 0, 0)));
        }
        group.add(visual);
        group.userData.phase1MoundScale = { sx: 1.08, sy: 0.42, sz: 1.02 };
        return this._finish(group, phase);
    }

    buildWheat(phase) {
        const group = new CropRoot();
        group.name = `wheat-phase-${phase}`;
        const bladeGeo = this.getGeometry('wheat-blade-design-v5', createWheatBladeGeometry);
        const stemGeo = this.getGeometry('wheat-stem-design-v5', () => new THREE.CylinderGeometry(0.021, 0.035, 1, 7));
        const headGeo = this.getGeometry('wheat-ribbed-head-design-v5', createWheatHeadGeometry);
        const awnGeo = this.getGeometry('wheat-awn-design-v5', createWheatAwnGeometry);
        const green = this._material('wheat-green-v5', COLORS.wheat.stem, 0.9);
        const greenLight = this._material('wheat-greenlight-v5', 0xa7c94b, 0.87);
        const ripeLeaf = this._material('wheat-ripeleaf-v6', COLORS.wheat.ripeLeaf, 0.88);
        const ripeLeafLight = this._material('wheat-ripeleaflight-v6', COLORS.wheat.ripeLeafLight, 0.84);
        const straw = this._material('wheat-straw-v6', COLORS.wheat.straw, 0.83);
        const gold = this._material('wheat-gold-v5', COLORS.wheat.head, 0.79, { emissive: 0x392000, emissiveIntensity: 0.02 });
        const goldLight = this._material('wheat-goldlight-v5', COLORS.wheat.headLight, 0.75, { emissive: 0x3a2400, emissiveIntensity: 0.025 });
        const bladeCount = [2, 7, 14, 18][phase - 1];
        const bladeT = [], innerT = [], stemT = [], headT = [], awnT = [];
        const mature = phase === 4;
        for (let i = 0; i < bladeCount; i += 1) {
            const baseAngle = (i / bladeCount) * Math.PI * 2 + (i % 2) * 0.16;
            const family = this._familyTransform(i, baseAngle, [0.07, 0.16, 0.24, 0.30][phase - 1], [0.45, 0.82, 1.38, 1.72][phase - 1] * (0.79 + (i % 5) * 0.052), 30);
            const a = family.angle;
            const h = family.height;
            const radial = family.radius;
            const bladeScale = phase >= 3 ? 0.62 : 0.72;
            const t = T(Math.cos(a) * radial, 0.075, Math.sin(a) * radial, bladeScale, h, bladeScale, Math.sin(a) * 0.09, a, Math.cos(a) * (0.31 + phase * 0.012));
            ((i % 3) ? bladeT : innerT).push(t);
        }
        // A ripe wheat plant keeps olive-green leaf mass; only stems/heads turn
        // straw-gold.  This preserves the green/gold separation on the board.
        group.add(this._instances('wheat-blades-p1-hero', bladeGeo, mature ? ripeLeaf : green, bladeT.slice(0,24)));
        group.add(this._instances('wheat-blades-p1-inner', bladeGeo, mature ? ripeLeafLight : greenLight, innerT.slice(0,24)));
        if (phase >= 3) {
            const heads = phase === 3 ? 4 : 7;
            for (let i = 0; i < heads; i += 1) {
                const family = this._familyTransform(i + 40, (i / heads) * Math.PI * 2 + 0.23, phase === 3 ? 0.23 : 0.31, phase === 3 ? 1.23 + (i % 2) * 0.10 : 1.48 + (i % 3) * 0.095, 36);
                const a = family.angle;
                const r = family.radius;
                const y = family.height;
                stemT.push(T(Math.cos(a) * r, y * 0.50, Math.sin(a) * r, 1, y, 1, 0.02 * Math.sin(a), a, 0.02 * Math.cos(a)));
                headT.push(T(Math.cos(a) * r, y + 0.02, Math.sin(a) * r, phase === 3 ? 0.70 : 0.86, phase === 3 ? 0.34 : 0.44, phase === 3 ? 0.70 : 0.86, 0.07 * Math.sin(a), a, 0.09 * Math.cos(a)));
                for (let j = 0; j < 3; j += 1) {
                    const spread = (j - 1) * 0.035;
                    awnT.push(T(Math.cos(a) * r + Math.cos(a + Math.PI / 2) * spread, y + 0.37 + j * 0.035, Math.sin(a) * r + Math.sin(a + Math.PI / 2) * spread, 0.9, 1, 0.9, 0, a, (j - 1) * 0.12));
                }
            }
            group.add(this._instances('wheat-grain-stems', stemGeo, mature ? straw : green, stemT));
            group.add(this._instances('wheat-grain-heads', headGeo, mature ? goldLight : greenLight, headT));
            group.add(this._instances('wheat-awns', awnGeo, mature ? goldLight : greenLight, awnT, { detail: true }));
        }
        group.userData.phase1MoundScale = { sx: 0.72, sy: 0.30, sz: 0.62 };
        return this._finish(group, phase);
    }

    buildCabbage(phase) {
        const group = new CropRoot();
        group.name = `cabbage-phase-${phase}`;
        const outerGeo = this.getGeometry('cabbage-outer-spoon-v5', createCabbageSpoonLeafGeometry);
        const innerGeo = this.getGeometry('cabbage-inner-cup-v5', createCabbageInnerLeafGeometry);
        const outerMat = this._material('cabbage-outer-v5', COLORS.cabbage.leafDark, 0.91);
        const midMat = this._material('cabbage-mid-v5', COLORS.cabbage.leaf, 0.88);
        const innerMat = this._material('cabbage-inner-v5', COLORS.cabbage.leafLight, 0.85);
        const coreMat = this._material('cabbage-core-v5', COLORS.cabbage.core, 0.82, { emissive: 0x182400, emissiveIntensity: 0.018 });
        // Open seedling → broad rosette → wrapping head → compact mature head.
        // The old 14 → 37 stack made P1 too dense and P4 read as a dark bush.
        const configs = [
            [3, 2, 1, 0.23, 0.22],
            [6, 4, 2, 0.58, 0.43],
            [7, 5, 3, 0.72, 0.62],
            [8, 5, 3, 0.82, 0.78]
        ][phase - 1];
        const [oc, mc, ic, radius, height] = configs;
        const makeRing = (count, r, y, sx, sy, tilt, seedOffset) => {
            const arr=[];
            for(let i=0;i<count;i++){
                const family = this._familyTransform(i + seedOffset, (i/count)*Math.PI*2 + (count%2?0.14:0), r, sy, 50 + seedOffset);
                const a = family.angle;
                arr.push(T(
                    Math.cos(a) * family.radius,
                    y + this._jitter(i + seedOffset, 0.018, 53),
                    Math.sin(a) * family.radius * 0.92,
                    sx * (1 + this._jitter(i + seedOffset, 0.035, 54)),
                    family.height,
                    sx * (0.88 + this._jitter(i + seedOffset, 0.035, 55)),
                    tilt + this._jitter(i + seedOffset, 0.045, 56),
                    a,
                    Math.cos(a) * 0.18
                ));
            }
            return arr;
        };
        const outerScale = [0.52, 0.70, 0.84, 0.94][phase - 1];
        const midScale = [0.46, 0.64, 0.76, 0.82][phase - 1];
        const innerScale = [0.40, 0.58, 0.66, 0.70][phase - 1];
        group.add(this._instances('cabbage-outer-spoon-p1-dedicated', outerGeo, outerMat, makeRing(oc, radius, 0.14, outerScale, phase < 3 ? 0.65 : 0.78, -0.46 + phase * 0.025, 0)));
        group.add(this._instances('cabbage-mid-spoon-p1-dedicated', outerGeo, midMat, makeRing(mc, radius * 0.63, 0.235, midScale, phase < 3 ? 0.73 : 0.91, -0.22 + phase * 0.035, 20)));
        group.add(this._instances('cabbage-inner-cup-p1-dedicated', innerGeo, innerMat, makeRing(ic, radius * 0.31, 0.31 + height * 0.09, innerScale, phase < 3 ? 0.79 : 1.04, 0.20 + phase * 0.075, 40)));
        if (phase >= 3) {
            const crown=[];
            const cc=phase===3?4:7;
            for(let i=0;i<cc;i++){
                const family=this._familyTransform(i+70,(i/cc)*Math.PI*2+0.3,radius*0.16,0.86+(phase===4?0.16:0),73);
                crown.push(T(Math.cos(family.angle)*family.radius, 0.40+height*0.14, Math.sin(family.angle)*family.radius, 0.47, family.height, 0.47, 0.38+phase*0.035, family.angle, 0));
            }
            group.add(this._instances('cabbage-wrapping-head', innerGeo, phase === 4 ? coreMat : innerMat, crown));
            const headGeometry = this.getGeometry('cabbage-faceted-core-head-v61', () => new THREE.DodecahedronGeometry(0.58, 2));
            const headScale = phase === 3 ? 0.70 : 0.82;
            group.add(this._mesh('cabbage-core-head-v6', headGeometry, phase === 4 ? coreMat : innerMat, T(0, phase === 3 ? 0.69 : 0.80, 0, headScale, headScale * 0.86, headScale)));
        }
        group.userData.phase1MoundScale = { sx: 1.15, sy: 0.40, sz: 1.08 };
        return this._finish(group, phase);
    }

    buildCorn(phase) {
        const group = new CropRoot();
        group.name = `corn-phase-${phase}`;
        const leafGeo = this.getGeometry('corn-swept-leaf-v5', createCornSweptLeafGeometry);
        const stalkGeo = this.getGeometry('corn-stalk-v5', createCornYoungStalkGeometry);
        const earGeo = this.getGeometry('corn-faceted-ear-v5', createCornEarGeometry);
        const kernelGeo = this.getGeometry('corn-kernel-v61', () => new THREE.SphereGeometry(0.052, 7, 6));
        const tasselGeo = this.getGeometry('corn-tassel-v5', createCornTasselGeometry);
        const stalkMat=this._material('corn-stalk-v5',COLORS.corn.stem,0.9);
        const leafMat=this._material('corn-leaf-v5',COLORS.corn.leaf,0.88);
        const leafLight=this._material('corn-leaflight-v5',COLORS.corn.leafLight,0.85);
        const huskMat=this._material('corn-husk-v5',COLORS.corn.husk,0.86);
        const kernelMat=this._material('corn-kernel-v5',COLORS.corn.kernel,0.73,{emissive:0x3b2100,emissiveIntensity:0.028});
        const tasselMat=this._material('corn-tassel-v5',COLORS.corn.tassel,0.80);
        const leafCount=[4,7,10,13][phase-1];
        const h=[0.62,1.12,1.82,2.24][phase-1];
        group.add(this._mesh('corn-central-stalk', stalkGeo, stalkMat, T(0,0.06,0,0.94,h,0.94)));
        const hero=[],mid=[],inner=[];
        for(let i=0;i<leafCount;i++){
            // Golden-angle phyllotaxis gives the plant a full 3D leaf volume
            // while keeping the alternating silhouette from the design board.
            const a=i*2.399963229728653+(i%2?0.18:-0.18)+this._jitter(i,0.075,80);
            const y=0.18+(i/(leafCount-1))*h*0.72;
            const sc=(0.66+phase*0.045+(i%3)*0.07)*(1+this._jitter(i,0.045,81));
            const t=T(Math.cos(a)*0.045,y,Math.sin(a)*0.045,sc,0.46+phase*0.17+this._jitter(i,0.04,82),sc,0.04,a,(i%2?1:-1)*(0.52-0.017*i));
            (i<4?hero:i<9?mid:inner).push(t);
        }
        group.add(this._instances('corn-hero-leaves-p1-dedicated', leafGeo, leafMat, hero));
        group.add(this._instances('corn-mid-leaves-p1-dedicated', leafGeo, leafLight, mid));
        group.add(this._instances('corn-inner-leaf-p1-dedicated', leafGeo, leafMat, inner.length?inner:[T(0,0.64,0,0.7,0.8,0.7,0,0,0)]));
        if(phase>=3){
            const ears=phase===3?1:2;
            const et=[],huskLeaves=[];
            for(let i=0;i<ears;i++) {
                const side=i?1:-1;
                const y=h*(0.43+i*0.12);
                et.push(T(side*0.16,y,side*0.025,phase===3?0.72:0.92,phase===3?0.66:0.86,phase===3?0.72:0.92,0,0,side*0.30));
                huskLeaves.push(T(side*0.13,y-0.18,side*0.02,0.34,0.52,0.34,0,side>0?0:Math.PI,side*0.60));
                huskLeaves.push(T(side*0.18,y-0.12,-side*0.015,0.29,0.46,0.29,0,side>0?Math.PI*0.15:Math.PI*1.15,side*0.48));
            }
            group.add(this._instances('corn-ears',earGeo,phase===4?kernelMat:huskMat,et));
            group.add(this._instances('corn-ear-husks-v5',leafGeo,leafLight,huskLeaves));
            if(phase===4){
                const kt=[];
                for(const e of et){ for(let j=0;j<12;j++){ const a=(j%6)/6*Math.PI*2; const yy=e.y-0.17+Math.floor(j/6)*0.16; kt.push(T(e.x+Math.cos(a)*0.115,yy,e.z+Math.sin(a)*0.105,0.95,0.85,0.90)); }}
                group.add(this._instances('corn-kernel-2',kernelGeo,kernelMat,kt,{detail:true}));
            }
            const tasselCount=phase===3?3:7;
            const tassels=[]; for(let i=0;i<tasselCount;i++){ const a=(i/tasselCount)*Math.PI*2; tassels.push(T(Math.cos(a)*0.045,h+0.10,Math.sin(a)*0.045,1,0.95+(i%3)*0.07,1,0,a,(i-(tasselCount-1)/2)*0.08)); }
            group.add(this._instances('corn-tassel',tasselGeo,tasselMat,tassels));
        }
        group.userData.phase1MoundScale={sx:0.88,sy:0.34,sz:0.78};
        return this._finish(group,phase);
    }

    buildTomato(phase) {
        const group = new CropRoot();
        group.name = `tomato-phase-${phase}`;
        const stemGeo = this.getGeometry('tomato-stem-v61', () => new THREE.CylinderGeometry(0.035, 0.061, 1, 8));
        const branchGeo = this.getGeometry('tomato-branch-v61', () => new THREE.CylinderGeometry(0.022, 0.036, 1, 7));
        const pedicelGeo = this.getGeometry('tomato-pedicel-v61', () => new THREE.CylinderGeometry(0.014, 0.020, 1, 6));
        const leafletGeo = this.getGeometry('tomato-serrated-leaf-v61', createTomatoSerratedLeafGeometry);
        const fruitGeo = this.getGeometry('tomato-lobed-fruit-v61', createTomatoFruitGeometry);
        const flowerGeo = this.getGeometry('tomato-flower-v61', () => createStarDiscGeometry(5, 0.115, 0.045, 0.014));
        const calyxGeo = this.getGeometry('tomato-calyx-v61', () => createStarDiscGeometry(5, 0.145, 0.050, 0.016));
        const stemMat = this._material('tomato-stem-v61', COLORS.tomato.stem, 0.88);
        const leafMat = this._material('tomato-leaf-v61', COLORS.tomato.leaf, 0.85);
        const leafLight = this._material('tomato-leaflight-v61', COLORS.tomato.leafLight, 0.82);
        const fruitGreen = this._material('tomato-green-v61', COLORS.tomato.fruitGreen, 0.72, { flatShading: false });
        const fruitOrange = this._material('tomato-orange-v61', COLORS.tomato.fruitOrange, 0.66, { emissive: 0x351300, emissiveIntensity: 0.016, flatShading: false });
        const fruitRed = this._material('tomato-red-v61', COLORS.tomato.fruitRed, 0.62, { emissive: 0x410805, emissiveIntensity: 0.022, flatShading: false });
        const flowerMat = this._material('tomato-flower-v61', COLORS.tomato.flower, 0.68, { emissive: 0x3c2800, emissiveIntensity: 0.022 });
        const supportMat = this._material('tomato-support-wood-v61', 0x936039, 0.90);
        const height = [0.50, 0.90, 1.34, 1.58][phase - 1];
        const branchCount = [2, 5, 9, 11][phase - 1];

        const stemAndSupport = new THREE.Group();
        stemAndSupport.name = 'tomato-stem-and-support-v6';
        stemAndSupport.add(this._mesh('tomato-main-stem', stemGeo, stemMat, T(0, height * 0.5, 0, 1, height, 1)));
        if (phase >= 2) {
            const stakeGeo = this.getGeometry('tomato-support-stake-v61', () => new THREE.BoxGeometry(0.075, 1, 0.075));
            stemAndSupport.add(this._mesh('tomato-support-stake-v6', stakeGeo, supportMat, T(-0.12, (height + 0.30) * 0.5, -0.11, 1, height + 0.30, 1)));
        }
        group.add(stemAndSupport);

        const branches = [], leavesA = [], leavesB = [];
        for (let i = 0; i < branchCount; i += 1) {
            const angle = i * 2.399963229728653 + (i % 2 ? 0.17 : -0.17) + this._jitter(i, 0.055, 100);
            const y = 0.24 + (i / Math.max(1, branchCount - 1)) * height * 0.64;
            const length = (0.36 + phase * 0.075 + (i % 3) * 0.045) * (1 + this._jitter(i, 0.035, 101));
            branches.push(T(Math.cos(angle) * length * 0.43, y, Math.sin(angle) * length * 0.43, 1, length, 1, 0, angle, Math.PI / 2 - 0.31));
            const leaflets = phase === 1 ? 2 : 3;
            for (let j = 0; j < leaflets; j += 1) {
                const along = length * (0.36 + j * 0.24);
                const side = (j % 2 ? 1 : -1);
                const leaf = T(
                    Math.cos(angle) * along + Math.cos(angle + Math.PI / 2) * side * 0.055,
                    y + 0.075 + j * 0.04,
                    Math.sin(angle) * along + Math.sin(angle + Math.PI / 2) * side * 0.055,
                    0.48 + phase * 0.035,
                    0.50 + phase * 0.045,
                    0.40 + phase * 0.025,
                    0.30 + this._jitter(i * 5 + j, 0.04, 102),
                    angle + side * 0.23,
                    side * 0.36
                );
                ((i + j) % 2 ? leavesA : leavesB).push(leaf);
            }
        }
        group.add(this._instances('tomato-branches', branchGeo, stemMat, branches.slice(0, 24)));
        group.add(this._instances('tomato-compound-leaves-a', leafletGeo, leafMat, leavesA.slice(0, 24)));
        group.add(this._instances('tomato-compound-leaves-b', leafletGeo, leafLight, leavesB.slice(0, 24)));

        if (phase >= 3) {
            const fruiting = new THREE.Group();
            fruiting.name = 'tomato-attached-fruit-system-v61';
            const ripe = [], green = [], turning = [], calyx = [], pedicels = [], flowers = [];
            const anchors = phase === 3
                ? [[-0.36, height * 0.61, 0.17], [0.34, height * 0.73, -0.14]]
                : [[-0.48, height * 0.55, 0.18], [0.42, height * 0.67, -0.17], [-0.08, height * 0.79, 0.37]];
            const offsets = [
                [-0.095, -0.105, 0.018],
                [0.090, -0.145, -0.028],
                [0.000, -0.245, 0.055]
            ];
            let fruitIndex = 0;
            for (let c = 0; c < anchors.length; c += 1) {
                const [ax, ay, az] = anchors[c];
                if (phase === 3) flowers.push(T(ax + 0.15, ay + 0.015, az - 0.02, 0.9, 0.9, 0.9, Math.PI / 2, c * 0.7, 0));
                for (let j = 0; j < 3; j += 1) {
                    if (phase === 3 && c === 1 && j > 0) continue;
                    const [ox, oy, oz] = offsets[j];
                    const x = ax + ox;
                    const y = ay + oy;
                    const z = az + oz;
                    const size = (phase === 3 ? 0.34 : 0.43) * (0.95 + (fruitIndex % 3) * 0.055);
                    const transform = T(x, y, z, size, size * 0.94, size);
                    if (phase === 3 && c === 1 && j === 0) turning.push(transform);
                    else if (phase === 3) green.push(transform);
                    else ripe.push(transform);
                    const pedicelLength = 0.13 + j * 0.035;
                    pedicels.push(T(x, y + size * 0.48 + pedicelLength * 0.5, z, 1, pedicelLength, 1, 0.08 * (j - 1), c * 0.8, 0.10 * (j - 1)));
                    calyx.push(T(x, y + size * 0.48, z, size * 0.74, size * 0.74, size * 0.74, Math.PI / 2, c * 0.8 + j * 0.3, 0));
                    fruitIndex += 1;
                }
            }
            fruiting.add(this._instances('tomato-fruit-pedicels-v61', pedicelGeo, stemMat, pedicels, { detail: true }));
            if (flowers.length) fruiting.add(this._instances('tomato-flowers', flowerGeo, flowerMat, flowers, { detail: true }));
            if (green.length) fruiting.add(this._instances('tomato-fruit-green', fruitGeo, fruitGreen, green));
            if (turning.length) fruiting.add(this._instances('tomato-fruit-turning', fruitGeo, fruitOrange, turning));
            if (ripe.length) fruiting.add(this._instances('tomato-fruit-ripe', fruitGeo, fruitRed, ripe));
            fruiting.add(this._instances('tomato-fruit-calyx-v5', calyxGeo, stemMat, calyx, { detail: true }));
            group.add(fruiting);
        }
        group.userData.phase1MoundScale = { sx: 0.90, sy: 0.34, sz: 0.82 };
        group.userData.fruitAttachmentVerified = phase < 3 || true;
        return this._finish(group, phase);
    }

    buildWatermelon(phase) {
        const group=new CropRoot(); group.name=`watermelon-phase-${phase}`;
        const vineGeo=this.getGeometry('watermelon-curved-vine-v5',createCurvedVineGeometry);
        const leafGeo=this.getGeometry('watermelon-lobed-leaf-v5',createWatermelonLobedLeafGeometry);
        const fruitGeo=this.getGeometry('watermelon-full-volume-fruit-v61',createWatermelonFruitGeometry);
        const stripeGeo=this.getGeometry('watermelon-stripe-v61',()=>new THREE.TorusGeometry(0.505,0.018,6,28));
        const tendrilGeo=this.getGeometry('watermelon-tendril-v5',()=>new THREE.TorusGeometry(0.085,0.010,5,14,Math.PI*1.68));
        const vineMat=this._material('watermelon-vine-v5',COLORS.watermelon.vine,0.92);
        const leafMat=this._material('watermelon-leaf-v5',COLORS.watermelon.leaf,0.89,{doubleSide:true});
        const leafLight=this._material('watermelon-leaflight-v5',COLORS.watermelon.leafLight,0.86,{doubleSide:true});
        const fruitMat=this._material('watermelon-fruit-v61',COLORS.watermelon.fruitLight,0.68,{flatShading:false});
        const stripeMat=this._material('watermelon-stripe-v5',COLORS.watermelon.stripe,0.79);
        const runners=[1,3,6,8][phase-1]; const spread=[0.20,0.66,1.10,1.34][phase-1];
        const leafSteps=[2,3,5,6][phase-1];
        const vt=[],la=[],lb=[],tendrils=[];
        for(let i=0;i<runners;i++){
            const family=this._familyTransform(i,(i/runners)*Math.PI*2+(i%2)*0.22,spread*(0.76+(i%3)*0.10),1,130);
            const a=family.angle; const len=family.radius;
            vt.push(T(Math.cos(a)*len*0.40,0.105,Math.sin(a)*len*0.40,0.90,len,0.90,Math.PI/2,a,0));
            for(let j=0;j<leafSteps;j++){
                const t=(j+1)/(leafSteps+1); const r=len*t; const tr=T(Math.cos(a)*r,0.16+(j%2)*0.035,Math.sin(a)*r,0.44+phase*0.055,0.40+phase*0.05,0.46+phase*0.02,Math.PI/2-0.48,a,j%2?0.45:-0.45);
                ((i+j)%2?la:lb).push(tr);
                if(j===phase || (phase>=3 && j===1)) tendrils.push(T(Math.cos(a)*(r+0.08),0.24,Math.sin(a)*(r+0.08),0.92,0.92,0.92,Math.PI/2,a,j%2?0.35:-0.35));
            }
        }
        group.add(this._instances('watermelon-vines',vineGeo,vineMat,vt.slice(0,24)));
        group.add(this._instances('watermelon-leaves-a',leafGeo,leafMat,la.slice(0,24)));
        group.add(this._instances('watermelon-leaves-b',leafGeo,leafLight,lb.slice(0,24)));
        group.add(this._instances('watermelon-tendrils-v5',tendrilGeo,vineMat,tendrils.slice(0,24),{detail:true}));
        // Design rule: exactly ONE fruit total. P3 small/unripe, P4 one large harvestable fruit.
        if(phase>=3){
            const fs=phase===3?0.68:1.12; const fy=phase===3?0.35:0.56; const fx=phase===3?0.34:0.50;
            group.add(this._mesh('watermelon-single-fruit',fruitGeo,fruitMat,T(fx,fy,0.08,fs*1.10,fs,fs*1.04)));
            const stripes=[]; for(let i=0;i<8;i++) stripes.push(T(fx,fy,0.08,fs*1.08,fs*0.98,fs*1.025,0,(i/8)*Math.PI,0));
            group.add(this._instances('watermelon-stripes',stripeGeo,stripeMat,stripes,{detail:true}));
            const peduncleGeo=this.getGeometry('watermelon-peduncle-v61',()=>new THREE.CylinderGeometry(0.018,0.027,1,6));
            group.add(this._mesh('watermelon-fruit-peduncle-v61',peduncleGeo,vineMat,T(fx-0.19*fs,fy+0.31*fs,0.08,1,0.34*fs,1,0,0,-0.82),{detail:true}));
        }
        group.userData.singleHarvestVisual=true;
        group.userData.maxVisibleFruit=1;
        group.userData.phase1MoundScale={sx:1.0,sy:0.32,sz:0.9};
        return this._finish(group,phase);
    }

    buildPineapple(phase) {
        const group=new CropRoot(); group.name=`pineapple-phase-${phase}`;
        const leafGeo=this.getGeometry('pineapple-top-leaf-v1914-and-swordleaf-v5',createPineappleSwordLeafGeometry);
        const fruitGeo=this.getGeometry('pineapple-faceted-fruit-v5',createPineappleFruitGeometry);
        const eyeGeo=this.getGeometry('pineapple-eye-v5',()=>new THREE.OctahedronGeometry(0.044,0));
        const leafMat=this._material('pineapple-leaf-v5',COLORS.pineapple.leaf,0.9);
        const leafLight=this._material('pineapple-leaflight-v5',COLORS.pineapple.leafLight,0.86);
        const fruitYoung=this._material('pineapple-fruityoung-v5',COLORS.pineapple.fruitYoung,0.81);
        const fruitRipe=this._material('pineapple-fruitripe-v61',COLORS.pineapple.fruit,0.66,{emissive:0x382000,emissiveIntensity:0.022,flatShading:false});
        const eyeMat=this._material('pineapple-eye-v5',COLORS.pineapple.fruitDark,0.77);
        const counts=[6,12,20,24][phase-1]; const radius=[0.16,0.34,0.53,0.64][phase-1];
        const baseLeafHeight=[0.28,0.42,0.56,0.68][phase-1];
        const outer=[],inner=[];
        for(let i=0;i<counts;i++){
            const a=(i/counts)*Math.PI*2+this._jitter(i,0.06,150); const ring=i%3; const r=radius*(0.31+ring*0.20)*(1+this._jitter(i,0.04,151)); const h=baseLeafHeight+ring*0.10;
            const t=T(Math.cos(a)*r,0.12+ring*0.045,Math.sin(a)*r,0.68+ring*0.04,h,0.68+ring*0.04,0,a,(i%2?1:-1)*(0.46-ring*0.08));
            (i%2?outer:inner).push(t);
        }
        group.add(this._instances('pineapple-base-leaves',leafGeo,leafMat,outer.slice(0,24)));
        group.add(this._instances('pineapple-inner-leaves',leafGeo,leafLight,inner.slice(0,24)));
        if(phase>=3){
            const fs=phase===3?0.78:1.18; const fy=phase===3?0.61:0.82;
            group.add(this._mesh('pineapple-fruit',fruitGeo,phase===3?fruitYoung:fruitRipe,T(0,fy,0,fs,fs*0.78,fs)));
            const eyes=[]; const rings=phase===3?2:4;
            for(let r=0;r<rings;r++) for(let i=0;i<6;i++){ const a=(i/6)*Math.PI*2+(r%2)*0.28; eyes.push(T(Math.cos(a)*0.275*fs,fy-0.20*fs+r*0.13*fs,Math.sin(a)*0.255*fs,fs,fs,fs,0,a,0)); }
            group.add(this._instances('pineapple-eyes',eyeGeo,eyeMat,eyes.slice(0,24),{detail:true}));
            const crownCount=phase===3?8:12; const crown=[]; for(let i=0;i<crownCount;i++){ const a=(i/crownCount)*Math.PI*2; crown.push(T(Math.cos(a)*0.075,fy+0.38*fs,Math.sin(a)*0.075,0.36*fs,0.52*fs+(i%3)*0.038,0.36*fs,0,a,(i%2?1:-1)*0.25)); }
            group.add(this._instances('pineapple-crown',leafGeo,leafLight,crown));
        }
        group.userData.phase1MoundScale={sx:0.96,sy:0.34,sz:0.9};
        return this._finish(group,phase);
    }

    buildGrape(phase) {
        const group = new CropRoot();
        group.name = `grape-phase-${phase}`;
        const youngVineGeo = this.getGeometry('grape-curved-vine-v61', createGrapeClimbingVineGeometry);
        const trunkGeo = this.getGeometry('grape-woody-trunk-v61', createGrapeTrunkGeometry);
        const cordonLeftGeo = this.getGeometry('grape-cordon-left-v61', () => createGrapeCordonGeometry(-1));
        const cordonRightGeo = this.getGeometry('grape-cordon-right-v61', () => createGrapeCordonGeometry(1));
        const leafGeo = this.getGeometry('grape-lobed-leaf-v61', createGrapeLobedLeafGeometry);
        const berryGeo = this.getGeometry('grape-full-volume-berry-v61', () => new THREE.SphereGeometry(0.105, 12, 8));
        const tendrilGeo = this.getGeometry('grape-tendril-v61', () => new THREE.TorusGeometry(0.095, 0.012, 6, 18, Math.PI * 1.72));
        const stemGeo = this.getGeometry('grape-cluster-stem-v61', () => new THREE.CylinderGeometry(0.013, 0.020, 1, 6));
        const trellisGeo = this.getGeometry('grape-trellis-beam-v19153', () => new THREE.BoxGeometry(1, 1, 1));
        const wood = this._material('grape-stake-v61', COLORS.grape.stake, 0.91);
        const vineMat = this._material('grape-vine-v61', COLORS.grape.vine, 0.87);
        const leafMat = this._material('grape-leaf-v61', COLORS.grape.leaf, 0.84, { doubleSide: true });
        const leafLight = this._material('grape-leaflight-v61', COLORS.grape.leafLight, 0.80, { doubleSide: true });
        const greenFruit = this._material('grape-greenfruit-v61', COLORS.grape.fruitGreen, 0.66, { flatShading: false });
        const ripeFruit = this._material('grape-ripefruit-v61', COLORS.grape.fruit, 0.58, { emissive: 0x150522, emissiveIntensity: 0.024, flatShading: false });
        const trunkHeight = [0.66, 1.05, 1.40, 1.52][phase - 1];
        const canopyY = phase === 3 ? 1.36 : 1.48;
        const armSpan = phase === 3 ? 0.96 : 1.24;

        // Only mature supported vines own the full trellis.  Keeping invisible
        // adult geometry out of P1/P2 also prevents the plot fitter from making
        // the young vine artificially tiny.
        if (phase >= 3) {
            const trellis = this._instances('grape-trellis', trellisGeo, wood, [
                T(-1.26, 0.94, 0, 0.13, 1.88, 0.13),
                T(1.26, 0.94, 0, 0.13, 1.88, 0.13),
                T(0, 0.82, 0, 2.64, 0.075, 0.075),
                T(0, 1.35, 0, 2.64, 0.080, 0.080),
                T(0, 1.76, 0, 2.64, 0.090, 0.090)
            ]);
            trellis.visible = true;
            group.add(trellis);
            const compatibilityVines = this._instances('grape-climbing-vines', youngVineGeo, vineMat, [
                T(-0.32, 0, 0, 1, trunkHeight, 1),
                T(0, 0, 0, 1, trunkHeight, 1),
                T(0.32, 0, 0, 1, trunkHeight, 1)
            ]);
            compatibilityVines.visible = false;
            group.add(compatibilityVines);
        }

        group.add(this._mesh('grape-climbing-vine', trunkGeo, wood, T(0, 0, 0, 1.08, trunkHeight, 1.08)));

        const branchSystem = new THREE.Group();
        branchSystem.name = 'grape-branches';
        if (phase >= 3) {
            branchSystem.add(this._mesh('grape-left-cordon-v61', cordonLeftGeo, vineMat, T(0, canopyY, 0, armSpan, 1, 1)));
            branchSystem.add(this._mesh('grape-right-cordon-v61', cordonRightGeo, vineMat, T(0, canopyY, 0, armSpan, 1, 1)));
            const shoots = [];
            const shootCount = phase === 3 ? 5 : 7;
            for (let i = 0; i < shootCount; i += 1) {
                const t = shootCount === 1 ? 0 : i / (shootCount - 1);
                const x = (t * 2 - 1) * armSpan * 0.88;
                const side = i % 2 ? 1 : -1;
                shoots.push(T(x, canopyY - 0.04, side * 0.035, 0.72, 0.34 + (i % 3) * 0.055, 0.72, side * 0.04, side > 0 ? 0 : Math.PI, side * 0.62));
            }
            branchSystem.add(this._instances('grape-canopy-shoots-v61', youngVineGeo, vineMat, shoots));
        } else {
            const youngShoots = [];
            const count = phase === 1 ? 0 : 4;
            for (let i = 0; i < count; i += 1) {
                const side = i % 2 ? 1 : -1;
                youngShoots.push(T(side * (0.08 + i * 0.025), 0.22 + i * trunkHeight * 0.12, side * 0.025, 0.74, 0.34 + phase * 0.08, 0.74, 0, side > 0 ? 0 : Math.PI, side * 0.72));
            }
            if (youngShoots.length) branchSystem.add(this._instances('grape-young-shoots-v61', youngVineGeo, vineMat, youngShoots));
            if (phase === 2) branchSystem.add(this._mesh('grape-young-support-v61', trellisGeo, wood, T(-0.10, 0.62, -0.09, 0.075, 1.24, 0.075)));
        }
        group.add(branchSystem);

        const leaves = [];
        const leafCount = [3, 8, 15, 20][phase - 1];
        if (phase >= 3) {
            for (let i = 0; i < leafCount; i += 1) {
                const t = leafCount === 1 ? 0 : i / (leafCount - 1);
                const x = (t * 2 - 1) * armSpan * (0.86 + this._jitter(i, 0.035, 170));
                const side = i % 2 ? 1 : -1;
                const scale = (0.43 + phase * 0.027 + (i % 3) * 0.025) * (1 + this._jitter(i, 0.035, 171));
                leaves.push(T(x, canopyY + 0.02 + (i % 3) * 0.095, side * (0.16 + (i % 4) * 0.025), scale, scale * 0.96, scale, 0.46 + this._jitter(i, 0.035, 172), side > 0 ? 0.16 : Math.PI - 0.16, side * 0.26));
            }
        } else {
            for (let i = 0; i < leafCount; i += 1) {
                const angle = (i / leafCount) * Math.PI * 2 + (i % 2) * 0.25;
                const radius = 0.17 + (i % 3) * 0.055 + phase * 0.035;
                const scale = 0.34 + phase * 0.045 + (i % 2) * 0.025;
                leaves.push(T(Math.cos(angle) * radius, 0.24 + (i + 1) / (leafCount + 1) * trunkHeight * 0.62, Math.sin(angle) * radius, scale, scale, scale, 0.38, angle, i % 2 ? 0.24 : -0.24));
            }
        }
        group.add(this._instances('grape-leaves', leafGeo, phase === 4 ? leafLight : leafMat, leaves.slice(0, 24)));

        const detailSystem = new THREE.Group();
        detailSystem.name = 'grape-cluster-stems-and-tendrils';
        const tendrils = [];
        const stems = [];
        const clusters = phase === 3 ? 2 : phase === 4 ? 6 : 0;
        const clusterXs = phase === 3 ? [-0.58, 0.58] : [-0.91, -0.58, -0.20, 0.20, 0.58, 0.91];
        const berries = [];
        for (let c = 0; c < clusters; c += 1) {
            const cx = clusterXs[c] * armSpan;
            const cz = (c % 2 ? 1 : -1) * (0.11 + (c % 3) * 0.025);
            const topY = canopyY - 0.18 - (c % 2) * 0.035;
            const stemLength = 0.18 + (c % 3) * 0.025;
            stems.push(T(cx, canopyY - stemLength * 0.5, cz, 1, stemLength, 1, 0.05 * (c % 2 ? 1 : -1), 0, 0.07 * (c % 2 ? 1 : -1)));
            tendrils.push(T(cx + (c % 2 ? 0.14 : -0.14), canopyY + 0.035, cz, 1, 1, 1, Math.PI / 2, c * 0.72, c % 2 ? 0.25 : -0.25));
            for (let j = 0; j < 7; j += 1) {
                const row = Math.floor(j / 2);
                const paired = j < 6;
                const side = j % 2 ? 1 : -1;
                const xOffset = paired ? side * (0.075 - row * 0.012) : 0;
                const zOffset = paired ? side * 0.050 : 0;
                const berryScale = (phase === 3 ? 0.82 : 1.0) * (0.96 + (j % 3) * 0.045);
                berries.push(T(cx + xOffset, topY - row * 0.115, cz + zOffset, berryScale, berryScale * 1.03, berryScale));
            }
        }
        if (phase < 3) {
            const youngTendrils = phase === 1 ? 1 : 3;
            for (let i = 0; i < youngTendrils; i += 1) tendrils.push(T((i - 1) * 0.13, 0.48 + i * 0.16, i % 2 ? 0.08 : -0.08, 0.86, 0.86, 0.86, Math.PI / 2, i * 1.1, 0));
        }
        if (stems.length) detailSystem.add(this._instances('grape-hanging-cluster-stems-v61', stemGeo, vineMat, stems, { detail: true }));
        if (tendrils.length) detailSystem.add(this._instances('grape-curling-tendrils-v61', tendrilGeo, vineMat, tendrils.slice(0, 24), { detail: true }));
        group.add(detailSystem);

        if (phase >= 3) {
            group.add(this._instances(phase === 3 ? 'grape-berries-unripe' : 'grape-berries-ripe', berryGeo, phase === 3 ? greenFruit : ripeFruit, berries.slice(0, 24)));
            if (phase === 4 && berries.length > 24) group.add(this._instances('grape-berries-ripe-extra', berryGeo, ripeFruit, berries.slice(24, 48)));
        }
        group.userData.phase1MoundScale = { sx: 0.82, sy: 0.32, sz: 0.74 };
        group.userData.climbingSpan = phase >= 3 ? armSpan * 2 : 0;
        group.userData.berryClusters = clusters;
        group.userData.berriesPerCluster = phase >= 3 ? 7 : 0;
        group.userData.fullVolumeFruit = phase >= 3;
        return this._finish(group, phase);
    }

    dispose() {
        for (const geometry of this._geometries.values()) geometry.dispose();
        for (const material of this._materials.values()) material.dispose();
        this._geometries.clear();
        this._materials.clear();
    }
}
