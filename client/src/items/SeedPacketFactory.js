import * as THREE from 'three';
import { getCropVisual } from '../data/cropVisuals.js';

function createLabelTexture(cache, crop) {
    const cropId = String(crop?.id || crop?.seedId || 'seed');
    const key = `held-seed-label-${cropId}`;
    if (cache.textures.has(key)) return cache.textures.get(key);

    const visual = getCropVisual(cropId);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = visual.accent;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = visual.color;
    ctx.fillRect(0, 0, canvas.width, 86);

    ctx.strokeStyle = '#604a36';
    ctx.lineWidth = 12;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

    ctx.fillStyle = '#fffaf0';
    ctx.font = '700 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BLOOM', canvas.width / 2, 43);

    ctx.fillStyle = visual.color;
    ctx.beginPath();
    ctx.ellipse(128, 158, 34, 48, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(113, 132, 13, 30, 0.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#493b2c';
    ctx.font = '700 29px sans-serif';
    ctx.fillText(visual.shortName, canvas.width / 2, 246);
    ctx.font = '500 19px sans-serif';
    ctx.fillText('HẠT GIỐNG', canvas.width / 2, 282);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 2;
    return cache.trackTexture(key, texture);
}

export class SeedPacketFactory {
    static create(crop, cache) {
        const cropId = String(crop?.id || crop?.seedId || 'seed');
        const texture = createLabelTexture(cache, crop);
        const group = new THREE.Group();
        group.name = `held-seed-${cropId}`;

        const packetGeometry = cache.getGeometry('held-seed-packet-geo', () => new THREE.BoxGeometry(0.58, 0.76, 0.11));
        const packetMaterial = new THREE.MeshStandardMaterial({
            map: texture,
            roughness: 0.82,
            metalness: 0
        });
        packetMaterial.userData.ownedByHeldItem = true;

        const packet = new THREE.Mesh(packetGeometry, packetMaterial);
        packet.castShadow = true;
        group.add(packet);

        const foldMaterial = cache.getMaterial('held-seed-fold-mat', { color: 0x72543b, roughness: 0.9 });
        const foldGeometry = cache.getGeometry('held-seed-fold-geo', () => new THREE.BoxGeometry(0.61, 0.065, 0.13));
        const topFold = new THREE.Mesh(foldGeometry, foldMaterial);
        topFold.position.y = 0.37;
        group.add(topFold);

        group.rotation.set(-0.18, 0.18, -0.06);
        group.position.set(0, -0.02, 0.04);
        return group;
    }

    static createShovel(cache) {
        const group = new THREE.Group();
        group.name = 'held-shovel';

        const handleMaterial = cache.getMaterial('held-shovel-handle-mat', { color: 0x845b36, roughness: 0.9 });
        const metalMaterial = cache.getMaterial('held-shovel-metal-mat', { color: 0x9ba2a1, roughness: 0.55, metalness: 0.28 });
        const handleGeometry = cache.getGeometry('held-shovel-handle-geo', () => new THREE.CylinderGeometry(0.045, 0.05, 1.2, 8));
        const bladeGeometry = cache.getGeometry('held-shovel-blade-geo', () => new THREE.ConeGeometry(0.2, 0.42, 5));

        const handle = new THREE.Mesh(handleGeometry, handleMaterial);
        handle.position.y = -0.1;
        handle.castShadow = true;
        group.add(handle);

        const blade = new THREE.Mesh(bladeGeometry, metalMaterial);
        blade.position.y = -0.84;
        blade.rotation.z = Math.PI;
        blade.scale.set(1, 1, 0.42);
        blade.castShadow = true;
        group.add(blade);

        group.rotation.set(0.2, 0, -0.38);
        group.position.set(0.02, -0.25, 0.05);
        return group;
    }

    static disposeHeldItem(group) {
        group?.traverse?.((object) => {
            if (object.material?.userData?.ownedByHeldItem) object.material.dispose?.();
        });
    }
}
