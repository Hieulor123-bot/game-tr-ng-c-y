import * as THREE from 'three';
import { VISUAL_CONFIG } from '../data/visualConfig.js';

export class SceneManager {
    constructor() {
        this.instance = new THREE.Scene();
        this.instance.background = new THREE.Color(VISUAL_CONFIG.COLORS.SKY_BOTTOM);
        
        this.instance.fog = new THREE.Fog(
            VISUAL_CONFIG.COLORS.FOG,
            VISUAL_CONFIG.SCENE.FOG_NEAR,
            VISUAL_CONFIG.SCENE.FOG_FAR
        );
    }

    add(object) {
        this.instance.add(object);
    }

    remove(object) {
        this.instance.remove(object);
    }
}
