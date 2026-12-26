const CROP_WIND_PROFILES = Object.freeze({
    carrot: [0.020, 0.026, 0.023, 0.019],
    wheat: [0.032, 0.044, 0.040, 0.032],
    cabbage: [0.010, 0.012, 0.010, 0.008],
    corn: [0.021, 0.028, 0.025, 0.020],
    tomato: [0.018, 0.023, 0.020, 0.015],
    watermelon: [0.006, 0.008, 0.007, 0.005],
    pineapple: [0.011, 0.014, 0.012, 0.010],
    grape: [0.015, 0.020, 0.017, 0.013]
});

function stableOffset(value = '') {
    const text = String(value);
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 4294967295 * Math.PI * 2;
}

export class EnvironmentAnimator {
    constructor(quality = {}) {
        this.time = 0;
        this.enabled = true;
        this.quality = { ...quality };
        this.swayObjects = [];
        this.cropObjects = new Map();
        this.waterObjects = [];
        this.cloudObjects = [];
        this.smokeObjects = [];
        this.windStrength = 1;
    }

    setQuality(quality = {}) {
        this.quality = { ...this.quality, ...quality };
    }

    registerSway(object, { speed = 1.5, magnitude = 0.05, offset = Math.random() * 10, swayX = true, swayY = false } = {}) {
        if (!object || this.swayObjects.some((entry) => entry.object === object)) return;
        this.swayObjects.push({
            object,
            speed,
            magnitude,
            offset,
            baseZ: object.rotation.z,
            baseX: object.rotation.x,
            baseY: object.rotation.y,
            swayX,
            swayY
        });
    }

    registerCrop(object, { cropType = '', phase = 1, plotId = '' } = {}) {
        if (!object) return null;
        this.unregisterCrop(object, { restore: false });
        const type = String(cropType || object.userData?.cropType || '').toLowerCase();
        const safePhase = Math.max(1, Math.min(4, Math.floor(Number(phase || object.userData?.currentPhase || 1))));
        const magnitude = CROP_WIND_PROFILES[type]?.[safePhase - 1] ?? 0.014;
        const entry = {
            object,
            cropType: type,
            phase: safePhase,
            magnitude,
            offset: stableOffset(plotId || object.userData?.plotId || object.uuid),
            baseX: object.rotation.x,
            baseY: object.rotation.y,
            baseZ: object.rotation.z
        };
        object.userData.windAnimated = true;
        object.userData.windMagnitude = magnitude;
        this.cropObjects.set(object, entry);
        return entry;
    }

    unregisterCrop(object, { restore = true } = {}) {
        const entry = this.cropObjects.get(object);
        if (!entry) return false;
        if (restore && entry.object?.rotation) entry.object.rotation.set(entry.baseX, entry.baseY, entry.baseZ);
        if (entry.object?.userData) entry.object.userData.windAnimated = false;
        this.cropObjects.delete(object);
        return true;
    }

    registerWater(object, { highlight = null } = {}) {
        if (!object) return;
        this.waterObjects.push({
            object,
            highlight,
            baseOpacity: object.material?.opacity ?? 0.78,
            baseRoughness: object.material?.roughness ?? 0.22,
            baseEmissiveIntensity: object.material?.emissiveIntensity ?? 0,
            baseColor: object.material?.color?.clone?.() || null,
            highlightOpacity: highlight?.material?.opacity ?? 0.24,
            highlightRotation: highlight?.rotation?.z ?? 0,
            baseScaleX: object.scale.x,
            baseScaleY: object.scale.y,
            baseScaleZ: object.scale.z
        });
    }

    registerSmoke(object, { speed = 0.22, magnitude = 0.18 } = {}) {
        if (!object) return;
        const puffs = object.children.map((child, index) => ({
            child,
            index,
            x: child.position.x,
            y: child.position.y,
            z: child.position.z,
            scale: child.scale.clone?.() || null
        }));
        this.smokeObjects.push({ object, puffs, speed, magnitude });
    }

    registerCloud(object, speed = 0.35) {
        if (object) this.cloudObjects.push({ object, speed });
    }

    setEnabled(enabled) {
        this.enabled = Boolean(enabled);
        for (const entry of this.swayObjects) entry.object.rotation.set(entry.baseX, entry.baseY, entry.baseZ);
        for (const entry of this.cropObjects.values()) entry.object.rotation.set(entry.baseX, entry.baseY, entry.baseZ);
        for (const entry of this.waterObjects) {
            entry.object.scale.set(entry.baseScaleX, entry.baseScaleY, entry.baseScaleZ);
            if (entry.object.material) {
                entry.object.material.opacity = entry.baseOpacity;
                entry.object.material.roughness = entry.baseRoughness;
                entry.object.material.emissiveIntensity = entry.baseEmissiveIntensity;
                if (entry.baseColor) entry.object.material.color.copy(entry.baseColor);
            }
            if (entry.highlight?.material) entry.highlight.material.opacity = entry.highlightOpacity;
        }
        for (const entry of this.smokeObjects) entry.object.visible = this.enabled;
    }

    update(deltaTime) {
        if (!this.enabled || !Number.isFinite(deltaTime) || deltaTime <= 0) return;
        this.time += deltaTime;
        const windWave = Math.sin(this.time * 0.31) * 0.5 + 0.5;
        this.windStrength = 0.78 + windWave * 0.42;

        for (const entry of this.swayObjects) {
            const effectiveMagnitude = entry.magnitude * this.windStrength;
            const phase = this.time * entry.speed + entry.offset;
            entry.object.rotation.z = entry.baseZ + Math.sin(phase) * effectiveMagnitude;
            if (entry.swayX) entry.object.rotation.x = entry.baseX + Math.sin(phase * 0.7) * effectiveMagnitude * 0.6;
            if (entry.swayY) entry.object.rotation.y = entry.baseY + Math.cos(phase * 0.5) * effectiveMagnitude * 0.3;
        }

        const reduced = this.quality.mode === 'low' || this.quality.lowPower || this.quality.softwareRenderer;
        let cropIndex = 0;
        for (const entry of this.cropObjects.values()) {
            const object = entry.object;
            if (!object?.parent || object.visible === false || object.userData?.windVisible === false) {
                cropIndex += 1;
                continue;
            }
            if (reduced && (cropIndex++ + Math.floor(this.time * 20)) % 2) continue;
            const slow = Math.sin(this.time * 0.78 + entry.offset);
            const micro = Math.sin(this.time * 2.15 + entry.offset * 1.73);
            const response = entry.magnitude * this.windStrength;
            object.rotation.z = entry.baseZ + slow * response + micro * response * 0.14;
            object.rotation.x = entry.baseX + Math.cos(this.time * 0.63 + entry.offset) * response * 0.55;
            object.rotation.y = entry.baseY + Math.sin(this.time * 0.27 + entry.offset) * response * 0.08;
        }

        const waterWave = Math.sin(this.time * 1.35) * 0.5 + 0.5;
        for (const entry of this.waterObjects) {
            const material = entry.object.material;
            // Keep the shoreline footprint fixed.  Whole-mesh scaling made
            // water cross the rocks and its radial collision profile.
            entry.object.scale.set(entry.baseScaleX, entry.baseScaleY, entry.baseScaleZ);
            if (material) {
                material.opacity = entry.baseOpacity + (waterWave - 0.5) * 0.035;
                material.roughness = Math.max(0.12, entry.baseRoughness - waterWave * 0.055);
                material.emissiveIntensity = entry.baseEmissiveIntensity + waterWave * 0.018;
                if (entry.baseColor) {
                    material.color.copy(entry.baseColor);
                    material.color.r += (0.48 - material.color.r) * waterWave * 0.06;
                    material.color.g += (0.86 - material.color.g) * waterWave * 0.06;
                    material.color.b += (0.95 - material.color.b) * waterWave * 0.06;
                }
            }
            if (entry.highlight) {
                entry.highlight.rotation.z = entry.highlightRotation + this.time * 0.035;
                if (entry.highlight.material) entry.highlight.material.opacity = entry.highlightOpacity * (0.72 + waterWave * 0.38);
            }
        }

        for (const entry of this.smokeObjects) {
            entry.puffs.forEach((puff) => {
                const cycle = (this.time * entry.speed + puff.index / Math.max(1, entry.puffs.length)) % 1;
                puff.child.position.set(
                    puff.x + Math.sin(this.time * 0.6 + puff.index) * entry.magnitude * cycle,
                    puff.y + cycle * 1.8,
                    puff.z + Math.cos(this.time * 0.48 + puff.index) * entry.magnitude * 0.55 * cycle
                );
                if (puff.scale) puff.child.scale.copy(puff.scale).multiplyScalar(0.72 + cycle * 0.65);
            });
        }

        for (const entry of this.cloudObjects) {
            entry.object.position.x += entry.speed * deltaTime;
            if (entry.object.position.x > 100) entry.object.position.x = -100;
        }
    }
}
