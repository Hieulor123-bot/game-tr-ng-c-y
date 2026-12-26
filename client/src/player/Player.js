import { PlayerModelBuilder } from './PlayerModelBuilder.js';
import { PlayerAnimator } from './PlayerAnimator.js';

export class Player {
    constructor() {
        const { group, parts } = PlayerModelBuilder.build();
        this.instance = group;
        this.parts = parts;
        this.animator = new PlayerAnimator(parts);
        this.itemAnchor = parts.itemAnchor;
        this.position = this.instance.position;
        this.rotation = this.instance.rotation;
    }

    setHeldItem(object3D) {
        this.itemAnchor.clear();
        if (object3D) this.itemAnchor.add(object3D);
        this.animator.setHolding(Boolean(object3D));
    }

    playPlant() { this.animator.playAction('plant'); }
    playHarvest() { this.animator.playAction('harvest'); }
}
