import * as THREE from 'three';

function mesh(geometry, material, position, parent, castShadow = true) {
    const result = new THREE.Mesh(geometry, material);
    result.position.set(...position);
    result.castShadow = castShadow;
    result.receiveShadow = castShadow;
    parent.add(result);
    return result;
}

export class PlayerModelBuilder {
    static build() {
        const group = new THREE.Group();
        group.name = 'player';

        const skin = new THREE.MeshStandardMaterial({ color: 0xffd6ad, roughness: 0.78 });
        const cream = new THREE.MeshStandardMaterial({ color: 0xf3ead3, roughness: 0.82 });
        const overalls = new THREE.MeshStandardMaterial({ color: 0x58775b, roughness: 0.84 });
        const hairMaterial = new THREE.MeshStandardMaterial({ color: 0x5a3824, roughness: 0.92 });
        const leather = new THREE.MeshStandardMaterial({ color: 0x4a3022, roughness: 0.9 });
        const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x29231f, roughness: 0.88 });
        const mouthMaterial = new THREE.MeshStandardMaterial({ color: 0xb86262, roughness: 0.82 });
        const straw = new THREE.MeshStandardMaterial({ color: 0xe8c66f, roughness: 0.94 });
        const hatBand = new THREE.MeshStandardMaterial({ color: 0x5b7657, roughness: 0.9 });

        const torso = mesh(new THREE.BoxGeometry(1.05, 1.35, 0.62), overalls, [0, 1.55, 0], group);
        const shirtPanel = mesh(new THREE.BoxGeometry(0.76, 0.45, 0.05), cream, [0, 1.98, 0.335], group, false);

        // All facial and hat parts live under one pivot so animation can never
        // separate the face, hair or straw hat from the head mesh.
        const headPivot = new THREE.Group();
        headPivot.name = 'player-head-pivot';
        headPivot.position.set(0, 2.68, 0);
        group.add(headPivot);

        const head = mesh(new THREE.BoxGeometry(0.9, 0.86, 0.84), skin, [0, 0, 0], headPivot);
        const hair = mesh(new THREE.BoxGeometry(0.94, 0.26, 0.91), hairMaterial, [0, 0.45, -0.02], headPivot);
        hair.rotation.z = -0.03;

        const fringe = mesh(new THREE.BoxGeometry(0.72, 0.21, 0.15), hairMaterial, [0.06, 0.33, 0.4], headPivot);
        fringe.rotation.z = -0.12;

        const eyeGeometry = new THREE.BoxGeometry(0.1, 0.12, 0.045);
        const leftEye = mesh(eyeGeometry, eyeMaterial, [-0.2, 0.08, 0.43], headPivot, false);
        const rightEye = mesh(eyeGeometry, eyeMaterial, [0.2, 0.08, 0.43], headPivot, false);
        const mouth = mesh(new THREE.BoxGeometry(0.19, 0.045, 0.045), mouthMaterial, [0, -0.16, 0.43], headPivot, false);

        const hatBrim = mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.08, 12), straw, [0, 0.58, 0], headPivot);
        const hatCrown = mesh(new THREE.CylinderGeometry(0.44, 0.52, 0.42, 10), straw, [0, 0.8, 0], headPivot);
        const hatRibbon = mesh(new THREE.CylinderGeometry(0.525, 0.525, 0.09, 10), hatBand, [0, 0.63, 0], headPivot, false);

        const leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(-0.72, 2.02, 0);
        group.add(leftArmPivot);
        const leftArm = mesh(new THREE.BoxGeometry(0.34, 0.92, 0.36), cream, [0, -0.44, 0], leftArmPivot);
        const leftGlove = mesh(new THREE.BoxGeometry(0.37, 0.28, 0.39), leather, [0, -0.98, 0], leftArmPivot);

        const rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.72, 2.02, 0);
        group.add(rightArmPivot);
        const rightArm = mesh(new THREE.BoxGeometry(0.34, 0.92, 0.36), cream, [0, -0.44, 0], rightArmPivot);
        const rightGlove = mesh(new THREE.BoxGeometry(0.37, 0.28, 0.39), leather, [0, -0.98, 0], rightArmPivot);

        const leftLegPivot = new THREE.Group();
        leftLegPivot.position.set(-0.27, 0.82, 0);
        group.add(leftLegPivot);
        const leftLeg = mesh(new THREE.BoxGeometry(0.43, 0.92, 0.44), overalls, [0, -0.42, 0], leftLegPivot);
        const leftShoe = mesh(new THREE.BoxGeometry(0.5, 0.24, 0.64), leather, [0, -0.91, 0.1], leftLegPivot);

        const rightLegPivot = new THREE.Group();
        rightLegPivot.position.set(0.27, 0.82, 0);
        group.add(rightLegPivot);
        const rightLeg = mesh(new THREE.BoxGeometry(0.43, 0.92, 0.44), overalls, [0, -0.42, 0], rightLegPivot);
        const rightShoe = mesh(new THREE.BoxGeometry(0.5, 0.24, 0.64), leather, [0, -0.91, 0.1], rightLegPivot);

        const itemAnchor = new THREE.Group();
        itemAnchor.name = 'heldItemAnchor';
        itemAnchor.position.set(0, -0.8, 0.32);
        rightArmPivot.add(itemAnchor);

        return {
            group,
            parts: {
                torso, shirtPanel, headPivot, head, hair, fringe, leftEye, rightEye, mouth,
                hatBrim, hatCrown, hatRibbon,
                leftArm, rightArm, leftGlove, rightGlove, leftArmPivot, rightArmPivot,
                leftLeg, rightLeg, leftLegPivot, rightLegPivot,
                leftShoe, rightShoe, itemAnchor
            }
        };
    }
}
