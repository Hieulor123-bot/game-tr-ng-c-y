export class PlayerAnimator {
    constructor(parts) {
        this.parts = parts;
        this.head = parts.headPivot || parts.head;
        this.time = 0;
        this.holding = false;
        this.action = null;
        this.actionTime = 0;
        this.base = {
            torsoPosition: { x: parts.torso.position.x, y: parts.torso.position.y, z: parts.torso.position.z },
            headPosition: { x: this.head.position.x, y: this.head.position.y, z: this.head.position.z },
            torsoRotation: { x: parts.torso.rotation.x, y: parts.torso.rotation.y, z: parts.torso.rotation.z },
            headRotation: { x: this.head.rotation.x, y: this.head.rotation.y, z: this.head.rotation.z },
            leftArmRotation: { x: parts.leftArmPivot.rotation.x, y: parts.leftArmPivot.rotation.y, z: parts.leftArmPivot.rotation.z },
            rightArmRotation: { x: parts.rightArmPivot.rotation.x, y: parts.rightArmPivot.rotation.y, z: parts.rightArmPivot.rotation.z },
            leftLegRotation: { x: parts.leftLegPivot.rotation.x, y: parts.leftLegPivot.rotation.y, z: parts.leftLegPivot.rotation.z },
            rightLegRotation: { x: parts.rightLegPivot.rotation.x, y: parts.rightLegPivot.rotation.y, z: parts.rightLegPivot.rotation.z }
        };
    }

    setHolding(value) {
        this.holding = Boolean(value);
    }

    playAction(name) {
        this.action = name;
        this.actionTime = 0;
    }

    update(deltaTime, velocity, grounded = true) {
        this.time += deltaTime;
        this.resetPose();

        if (this.action) {
            this.actionTime += deltaTime;
            this.animateAction();
            if (this.actionTime > 0.55) this.action = null;
            return;
        }

        if (!grounded) {
            this.animateJump();
            return;
        }

        const speedSq = velocity.lengthSq();
        if (speedSq < 0.01) this.animateIdle();
        else this.animateMove(speedSq > 100 ? 1.35 : 1);
    }

    resetPose() {
        const { parts, base, head } = this;
        parts.torso.position.set(base.torsoPosition.x, base.torsoPosition.y, base.torsoPosition.z);
        head.position.set(base.headPosition.x, base.headPosition.y, base.headPosition.z);

        parts.torso.rotation.set(base.torsoRotation.x, base.torsoRotation.y, base.torsoRotation.z);
        head.rotation.set(base.headRotation.x, base.headRotation.y, base.headRotation.z);
        parts.leftArmPivot.rotation.set(base.leftArmRotation.x, base.leftArmRotation.y, base.leftArmRotation.z);
        parts.rightArmPivot.rotation.set(base.rightArmRotation.x, base.rightArmRotation.y, base.rightArmRotation.z);
        parts.leftLegPivot.rotation.set(base.leftLegRotation.x, base.leftLegRotation.y, base.leftLegRotation.z);
        parts.rightLegPivot.rotation.set(base.rightLegRotation.x, base.rightLegRotation.y, base.rightLegRotation.z);
    }

    applyHoldingPose() {
        if (!this.holding) return;
        this.parts.rightArmPivot.rotation.x = -0.72;
        this.parts.rightArmPivot.rotation.z = -0.18;
    }

    animateIdle() {
        const bob = Math.sin(this.time * 2.1) * 0.025;
        const sway = Math.sin(this.time * 1.2) * 0.015;
        this.parts.torso.position.y += bob;
        this.parts.torso.position.x = this.base.torsoPosition.x + sway;
        this.head.position.y += bob;
        this.head.rotation.y = Math.sin(this.time * 0.8) * 0.035;
        this.head.rotation.x = Math.cos(this.time * 1.1) * 0.025;
        this.parts.leftArmPivot.rotation.x = Math.sin(this.time * 1.4) * 0.04;
        this.parts.leftArmPivot.rotation.z = Math.sin(this.time * 1.8) * 0.02;
        this.parts.rightArmPivot.rotation.x = -Math.sin(this.time * 1.4) * 0.04;
        this.parts.rightArmPivot.rotation.z = Math.sin(this.time * 1.8) * 0.02;
        this.applyHoldingPose();
    }

    animateMove(multiplier) {
        const swing = Math.sin(this.time * 8 * multiplier) * 0.65;
        const bob = Math.abs(Math.cos(this.time * 8 * multiplier)) * 0.08;
        const twist = Math.sin(this.time * 4 * multiplier) * 0.08;
        this.parts.torso.position.y += bob;
        this.parts.torso.rotation.z = twist;
        this.head.position.y += bob;
        this.head.rotation.y = twist * 0.12;
        this.head.rotation.x = Math.sin(this.time * 4 * multiplier) * 0.025;
        this.parts.leftLegPivot.rotation.x = swing;
        this.parts.rightLegPivot.rotation.x = -swing;
        this.parts.leftArmPivot.rotation.x = -swing * 0.85;
        this.parts.leftArmPivot.rotation.z = Math.sin(this.time * 4 * multiplier) * 0.04;
        this.parts.rightArmPivot.rotation.x = swing * 0.85;
        this.parts.rightArmPivot.rotation.z = -Math.sin(this.time * 4 * multiplier) * 0.04;
        this.applyHoldingPose();
    }

    animateJump() {
        this.parts.torso.position.y += 0.08;
        this.parts.torso.rotation.x = 0.08;
        this.head.rotation.x = -0.06;
        this.parts.leftLegPivot.rotation.x = -0.52;
        this.parts.rightLegPivot.rotation.x = -0.52;
        this.parts.leftArmPivot.rotation.x = -0.42;
        this.parts.leftArmPivot.rotation.z = -0.08;
        this.parts.rightArmPivot.rotation.x = -0.42;
        this.parts.rightArmPivot.rotation.z = 0.08;
        this.applyHoldingPose();
    }

    animateAction() {
        const progress = Math.min(this.actionTime / 0.55, 1);
        const arc = Math.sin(progress * Math.PI);
        const bounce = Math.sin(progress * Math.PI * 2) * 0.02;
        this.parts.torso.rotation.x = arc * 0.22;
        this.parts.torso.position.y += bounce;
        this.head.rotation.x = -arc * 0.1;
        this.head.position.y += bounce;
        if (this.action === 'plant') {
            this.parts.leftArmPivot.rotation.x = -0.65 - arc * 0.75;
            this.parts.rightArmPivot.rotation.x = -0.75 - arc * 0.75;
            this.parts.leftArmPivot.rotation.z = -arc * 0.15;
            this.parts.rightArmPivot.rotation.z = arc * 0.15;
        } else {
            this.parts.leftArmPivot.rotation.x = -arc * 1.3;
            this.parts.rightArmPivot.rotation.x = -arc * 1.1;
            this.parts.leftArmPivot.rotation.z = -arc * 0.1;
            this.parts.rightArmPivot.rotation.z = arc * 0.1;
        }
    }
}
