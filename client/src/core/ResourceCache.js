import * as THREE from 'three';

export class ResourceCache {
    constructor() {
        this.materials = new Map();
        this.geometries = new Map();
        this.textures = new Map();
    }

    getMaterial(key, config = {}) {
        if (!this.materials.has(key)) {
            this.materials.set(key, new THREE.MeshStandardMaterial(config));
        }
        return this.materials.get(key);
    }

    getBasicMaterial(key, config = {}) {
        if (!this.materials.has(key)) {
            this.materials.set(key, new THREE.MeshBasicMaterial(config));
        }
        return this.materials.get(key);
    }

    getGeometry(key, geometryFactory) {
        if (!this.geometries.has(key)) {
            this.geometries.set(key, geometryFactory());
        }
        return this.geometries.get(key);
    }

    trackTexture(key, texture) {
        if (!this.textures.has(key)) this.textures.set(key, texture);
        return this.textures.get(key);
    }

    clear() {
        for (const material of this.materials.values()) material.dispose?.();
        for (const geometry of this.geometries.values()) geometry.dispose?.();
        for (const texture of this.textures.values()) texture.dispose?.();
        this.materials.clear();
        this.geometries.clear();
        this.textures.clear();
    }
}
