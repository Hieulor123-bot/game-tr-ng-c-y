import { TerrainBuilder } from './TerrainBuilder.js';
import { DirtPathBuilder } from './DirtPathBuilder.js';
import { FenceBuilder } from './FenceBuilder.js';
import { BarnBuilder } from './BarnBuilder.js';
import { FarmHouseBuilder } from './FarmHouseBuilder.js';
import { PondBuilder } from './PondBuilder.js';
import { FarmPlotBuilder } from './FarmPlotBuilder.js';
import { Meadow } from '../vegetation/Meadow.js';

import { WorldPropsBuilder } from './WorldPropsBuilder.js';
import { LivingDetailBuilder } from './LivingDetailBuilder.js';
import { mapConfig } from '../data/mapConfig.js';

function keepCriticalFarmVisible(root) {
    root?.traverse?.((object) => {
        if (object?.isMesh || object?.isInstancedMesh) object.frustumCulled = false;
    });
}

export class FarmWorld {
    constructor(scene, resourceCache, environmentAnimator, quality = {}) {
        this.scene = scene;
        this.cache = resourceCache;
        this.animator = environmentAnimator;
        this.quality = quality || {};
        this.colliders = [];
        this.interactables = [];
        this.worldBounds = { minX: -60, maxX: 60, minZ: -58, maxZ: 60 };
        this.npc = null;
        this.npcUpdateElapsed = 0;
        this.build();
    }

    build() {
        TerrainBuilder.build(this.scene, this.cache, this.quality);
        DirtPathBuilder.build(this.scene, this.cache);
        const fence = FenceBuilder.build(this.scene, this.cache, 70, this.quality);
        const house = FarmHouseBuilder.build(this.scene, this.cache, mapConfig.farmhouse.x, mapConfig.farmhouse.z);
        const barn = BarnBuilder.build(this.scene, this.cache, mapConfig.barn.x, mapConfig.barn.z);
        const pond = PondBuilder.build(this.scene, this.cache, mapConfig.pond.x, mapConfig.pond.z, this.quality);
        this.plots = FarmPlotBuilder.build(this.scene, this.cache);
        this.meadow=new Meadow(this.scene);
        this.livingDetails = LivingDetailBuilder.build(this.scene, this.cache, this.quality);
        const props = WorldPropsBuilder.build(this.scene, this.cache);

        // The core farm must not disappear during Android WebView resize/orientation
        // transitions. Only a small number of central meshes are pinned this way.
        [this.plots?.[0]?.parent]
            .forEach(keepCriticalFarmVisible);
        // Independent fixed cells have reliable local bounds, even after resize.
        for (const cell of this.plots) cell.frustumCulled=true;
        this.colliders.push(...fence.colliders, house.collider, barn.collider, pond.collider, ...props.colliders);
        this.interactables.push(
            ...(props.interactables || []),
            {
                id: 'fishing-pond',
                type: 'fishing',
                x: pond.fishingPoint?.x ?? (mapConfig.pond.x - 10.1),
                z: pond.fishingPoint?.z ?? mapConfig.pond.z,
                radius: 3.0,
                label: 'Hồ Câu Cá',
                buttonLabel: 'CÂU CÁ',
                placeholder: 'Tính năng câu cá đang được phát triển'
            }
        );
        this.npc = props.npc || null;
        this.animator.registerWater(pond.water, { highlight: pond.waterHighlight });
        this.animator.registerSmoke?.(house.smoke);

        props.clouds.forEach((cloud, index) => this.animator.registerCloud(cloud, 0.24 + index * 0.025));
    }

    update(deltaTime, playerPosition) {

        if (!this.npc || !playerPosition) return;

        this.npcUpdateElapsed += deltaTime;
        if (this.npcUpdateElapsed < 0.1) return;
        const elapsed = Math.min(this.npcUpdateElapsed, 0.25);
        this.npcUpdateElapsed %= 0.1;

        const headPivot = this.npc.userData.headPivot;
        if (!headPivot) return;

        const worldX = Number(this.npc.userData.worldX) || 0;
        const worldZ = Number(this.npc.userData.worldZ) || 0;
        const dx = playerPosition.x - worldX;
        const dz = playerPosition.z - worldZ;
        const distanceSquared = dx * dx + dz * dz;
        const homeHeadRotation = Number(this.npc.userData.homeHeadRotationY) || 0;
        const maxHeadYaw = Math.max(0.2, Number(this.npc.userData.maxHeadYaw) || Math.PI * 0.30);
        const worldTargetYaw = Math.atan2(dx, dz);
        let relativeTarget = worldTargetYaw - this.npc.rotation.y;
        relativeTarget = Math.atan2(Math.sin(relativeTarget), Math.cos(relativeTarget));
        const targetRotation = distanceSquared < 144
            ? Math.max(-maxHeadYaw, Math.min(maxHeadYaw, relativeTarget))
            : homeHeadRotation;

        let difference = targetRotation - headPivot.rotation.y;
        difference = Math.atan2(Math.sin(difference), Math.cos(difference));
        const turnSpeed = distanceSquared < 144 ? 4 : 2;
        headPivot.rotation.y += difference * Math.min(elapsed * turnSpeed, 1);
    }
}
