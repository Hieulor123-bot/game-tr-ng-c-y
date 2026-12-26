import * as THREE from 'three';

export class FogSystem {
  constructor(scene) {
    this.scene = scene;
    this.fog = new THREE.Fog(0xdcefdc, 72, 205);
    scene.fog = this.fog;
  }

  setTimeState(state = {}) {
    const daylight = Number(state.daylight || 0);
    const night = Number(state.nightStrength || 0);
    const dayColor = new THREE.Color(0xdcefdc);
    const nightColor = new THREE.Color(state.bloodMoon ? 0x32151b : 0x111a31);
    this.fog.color.copy(dayColor.lerp(nightColor, state.isNight ? night : Math.max(0, 1 - daylight) * 0.35));
    this.fog.near = state.isNight ? 56 : 72;
    this.fog.far = state.isNight ? (state.bloodMoon ? 142 : 168) : 205;
    this.scene.background = this.fog.color;
  }
}
