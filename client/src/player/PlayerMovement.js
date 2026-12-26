import * as THREE from 'three';

const INPUT_DEAD_ZONE_SQ = 0.01;
const MIN_FORWARD_SQ = 0.0001;

function isInsideWalkableExclusion(position, collider, collisionRadius) {
    return Array.isArray(collider.exclusions) && collider.exclusions.some((area) => (
        position.x >= Number(area.minX) + collisionRadius &&
        position.x <= Number(area.maxX) - collisionRadius &&
        position.z >= Number(area.minZ) + collisionRadius &&
        position.z <= Number(area.maxZ) - collisionRadius
    ));
}

function sampleRadialCollider(collider, angle) {
    const radii = Array.isArray(collider.radii) ? collider.radii : [];
    if (radii.length < 3) return Math.max(0, Number(collider.radius) || 0);
    const twoPi = Math.PI * 2;
    const offset = Number(collider.angleOffset) || 0;
    let normalized = (angle - offset) % twoPi;
    if (normalized < 0) normalized += twoPi;
    const scaled = (normalized / twoPi) * radii.length;
    const lower = Math.floor(scaled) % radii.length;
    const upper = (lower + 1) % radii.length;
    const fraction = scaled - Math.floor(scaled);
    const lowerRadius = Math.max(0, Number(radii[lower]) || 0);
    const upperRadius = Math.max(0, Number(radii[upper]) || lowerRadius);
    return lowerRadius + (upperRadius - lowerRadius) * fraction;
}


export class PlayerMovement {
    constructor(player, camera, { colliders = [], worldBounds = null } = {}) {
        this.player = player;
        this.camera = camera;
        this.velocity = new THREE.Vector3();
        this.direction = new THREE.Vector3(0, 0, 1);
        this.cameraForward = new THREE.Vector3();
        this.cameraRight = new THREE.Vector3();
        this.nextPosition = new THREE.Vector3();
        this.speed = 8;
        this.runSpeed = 12;
        this.jumpSpeed = 8.4;
        this.gravity = 23;
        this.airControl = 0.62;
        this.verticalVelocity = 0;
        this.grounded = true;
        this.worldBounds = worldBounds || { minX: -60, maxX: 60, minZ: -58, maxZ: 60 };
        this.colliders = Array.isArray(colliders) ? colliders : [];
        this.collisionRadius = 0.7;
    }

    setColliders(colliders) {
        this.colliders = Array.isArray(colliders) ? colliders : [];
    }

    resetMotion() {
        this.velocity.set(0, 0, 0);
        this.verticalVelocity = 0;
        this.grounded = true;
        if (this.player?.position) this.player.position.y = 0;
    }

    isBlocked(position) {
        if (
            position.x < this.worldBounds.minX || position.x > this.worldBounds.maxX ||
            position.z < this.worldBounds.minZ || position.z > this.worldBounds.maxZ
        ) return true;

        for (const collider of this.colliders) {
            if (collider.type === 'circle' || collider.type === 'radial') {
                const insideWalkableExclusion = isInsideWalkableExclusion(position, collider, this.collisionRadius);
                if (insideWalkableExclusion) continue;

                const dx = position.x - collider.x;
                const dz = position.z - collider.z;
                const shorelineRadius = collider.type === 'radial'
                    ? sampleRadialCollider(collider, Math.atan2(dz, dx))
                    : Math.max(0, Number(collider.radius) || 0);
                const blockedRadius = this.collisionRadius + shorelineRadius;
                if (dx * dx + dz * dz < blockedRadius * blockedRadius) return true;
            } else if (collider.type === 'box') {
                if (
                    position.x + this.collisionRadius > collider.minX &&
                    position.x - this.collisionRadius < collider.maxX &&
                    position.z + this.collisionRadius > collider.minZ &&
                    position.z - this.collisionRadius < collider.maxZ
                ) return true;
            }
        }
        return false;
    }

    update(inputVector, isRunning, jumpRequested, deltaTime = 1 / 60) {
        const dt = Math.min(Math.max(Number(deltaTime) || 0, 0), 0.05);
        const current = this.player.position;
        this.velocity.set(0, 0, 0);

        if (jumpRequested && this.grounded) {
            this.verticalVelocity = this.jumpSpeed;
            this.grounded = false;
        }

        if (inputVector.lengthSq() >= INPUT_DEAD_ZONE_SQ) {
            this.camera.getWorldDirection(this.cameraForward);
            this.cameraForward.y = 0;
            if (this.cameraForward.lengthSq() < MIN_FORWARD_SQ) {
                this.cameraForward.set(Math.sin(this.player.rotation.y), 0, Math.cos(this.player.rotation.y));
            } else {
                this.cameraForward.normalize();
            }
            this.cameraRight.crossVectors(this.cameraForward, this.camera.up).normalize();

            this.direction
                .copy(this.cameraRight).multiplyScalar(inputVector.x)
                .addScaledVector(this.cameraForward, inputVector.y);
            if (this.direction.lengthSq() > MIN_FORWARD_SQ) this.direction.normalize();

            const moveSpeed = isRunning ? this.runSpeed : this.speed;
            const control = this.grounded ? 1 : this.airControl;
            this.velocity.copy(this.direction).multiplyScalar(moveSpeed * control);

            this.nextPosition.copy(current);
            this.nextPosition.x += this.velocity.x * dt;
            if (!this.isBlocked(this.nextPosition)) current.x = this.nextPosition.x;

            this.nextPosition.copy(current);
            this.nextPosition.z += this.velocity.z * dt;
            if (!this.isBlocked(this.nextPosition)) current.z = this.nextPosition.z;

            // Rotate the complete player root, not only the head/torso animation.
            const targetYaw = Math.atan2(this.direction.x, this.direction.z);
            const yawDelta = Math.atan2(
                Math.sin(targetYaw - this.player.rotation.y),
                Math.cos(targetYaw - this.player.rotation.y)
            );
            const turnFactor = 1 - Math.exp(-(isRunning ? 15 : 12) * dt);
            this.player.rotation.y += yawDelta * turnFactor;
            this.player.userData.facingYaw = this.player.rotation.y;
        }

        if (!this.grounded || this.verticalVelocity > 0) {
            this.verticalVelocity -= this.gravity * dt;
            current.y += this.verticalVelocity * dt;
            if (current.y <= 0) {
                current.y = 0;
                this.verticalVelocity = 0;
                this.grounded = true;
            }
        } else {
            current.y = 0;
        }
    }
}
