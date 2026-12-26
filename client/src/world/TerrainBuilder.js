import * as THREE from 'three';
import { VISUAL_CONFIG } from '../data/visualConfig.js';
import { mapConfig } from '../data/mapConfig.js';

function noise2d(x, y) {
    const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return value - Math.floor(value);
}

function createGroundTexture(size) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { alpha: false });
    const image = ctx.createImageData(size, size);
    const data = image.data;
    const broadGrid = new Float32Array(Math.ceil(size/20));
    const bladeGrid = new Float32Array(Math.ceil(size/3));
    for (let y = 0; y < size; y += 1) {
        if(y%20===0)for(let i=0;i<broadGrid.length;i++)broadGrid[i]=noise2d(i,y/20);
        if(y%3===0)for(let i=0;i<bladeGrid.length;i++)bladeGrid[i]=noise2d(i,y/3);
        for (let x = 0; x < size; x += 1) {
            const index = (y * size + x) * 4;
            const broad = broadGrid[Math.floor(x/20)];
            const fine = noise2d(x, y);
            const blade = bladeGrid[Math.floor(x/3)];
            const variation = (broad - 0.5) * 24 + (fine - 0.5) * 9 + (blade > 0.88 ? 10 : 0);
            data[index] = Math.max(45, Math.min(142, 102 + variation * 0.45));
            data[index + 1] = Math.max(86, Math.min(182, 145 + variation));
            data[index + 2] = Math.max(43, Math.min(118, 73 + variation * 0.38));
            data[index + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);

    // Fine dry-grass fibers add perceived detail without additional meshes.
    ctx.globalAlpha = 0.16;
    for (let i = 0; i < size * 0.55; i += 1) {
        const x = noise2d(i, 3) * size;
        const y = noise2d(i, 7) * size;
        const length = 1 + noise2d(i, 11) * 4;
        ctx.strokeStyle = noise2d(i, 13) > 0.5 ? '#d2c57a' : '#244d2d';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 0.5, y - length);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(7, 7);
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
}

export class TerrainBuilder {
    static build(scene, cache, quality = {}) {
        const width = Math.max(180, Number(mapConfig.terrain?.width) || 240);
        const depth = Math.max(180, Number(mapConfig.terrain?.depth) || 240);
        const segments = quality.lowPower ? 1 : 20;
        const textureSize = quality.lowPower ? 512 : (['ultra','high'].includes(quality.mode) ? 2048 : 1024);
        const geometry = cache.getGeometry(`terrain-ground-v2-${width}x${depth}-${segments}`, () => {
            const plane = new THREE.PlaneGeometry(width, depth, segments, segments);
            if (segments > 1) {
                const position = plane.attributes.position;
                for (let i = 0; i < position.count; i += 1) {
                    const x = position.getX(i);
                    const y = position.getY(i);
                    const edge = Math.min(1, Math.max(0, (Math.max(Math.abs(x), Math.abs(y)) - 58) / 52));
                    const undulation = (noise2d(x * 0.09, y * 0.09) - 0.5) * 0.55 * edge;
                    position.setZ(i, undulation);
                }
                plane.computeVertexNormals();
            }
            return plane;
        });
        const texture = cache.trackTexture(`terrain-grass-texture-${textureSize}`, createGroundTexture(textureSize));
        const material = cache.getMaterial(`terrain-grass-v2-${textureSize}`, {
            color: VISUAL_CONFIG.COLORS.GRASS,
            map: texture,
            roughness: 0.96,
            metalness: 0,
            polygonOffset: true,
            polygonOffsetFactor: 2,
            polygonOffsetUnits: 2
        });
        const ground = new THREE.Mesh(geometry, material);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.015;
        ground.receiveShadow = true;
        ground.name = 'farm-ground';
        scene.add(ground);
        return ground;
    }
}
