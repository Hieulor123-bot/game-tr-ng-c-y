import * as THREE from 'three';

export class CameraBounds {
    constructor({ mobile = false } = {}) {
        this.mobile = mobile;
        this.minZoom = mobile ? 12 : 9.5;
        this.maxZoom = mobile ? 34 : 48;
        this.worldBounds = { minX: -60, maxX: 60, minZ: -58, maxZ: 60 };
    }

    clampZoom(distance) {
        return THREE.MathUtils.clamp(distance, this.minZoom, this.maxZoom);
    }

    clampPosition(position) {
        position.x = THREE.MathUtils.clamp(position.x, this.worldBounds.minX, this.worldBounds.maxX);
        position.z = THREE.MathUtils.clamp(position.z, this.worldBounds.minZ, this.worldBounds.maxZ);
        return position;
    }
}
