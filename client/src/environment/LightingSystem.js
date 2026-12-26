import * as THREE from 'three';

function lerpColor(from, to, t) {
  return new THREE.Color(from).lerp(new THREE.Color(to), Math.min(1, Math.max(0, t)));
}

export class LightingSystem {
  constructor(scene, quality = {}) {
    this.scene = scene;
    this.quality = { ...quality };
    this.time = 0;
    this.enabled = true;
    this.currentShadowMapSize = 0;
    this.timeState = null;

    this.hemisphere = new THREE.HemisphereLight(0xfff7dc, 0x597b50, 1.15);
    scene.add(this.hemisphere);

    this.sun = new THREE.DirectionalLight(0xffe6ad, 1.4);
    this.sun.position.set(52, 92, 44);
    this.sun.shadow.camera.near = 8;
    this.sun.shadow.camera.far = 190;
    this.sun.shadow.camera.left = -72;
    this.sun.shadow.camera.right = 72;
    this.sun.shadow.camera.top = 72;
    this.sun.shadow.camera.bottom = -72;
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.018;
    scene.add(this.sun);

    this.fill = new THREE.DirectionalLight(0xb9d9ff, 0.38);
    this.fill.position.set(-40, 32, -28);
    scene.add(this.fill);

    this.rim = new THREE.DirectionalLight(0xffc9a3, 0.28);
    this.rim.position.set(45, 35, -60);
    scene.add(this.rim);

    this.moonLight = new THREE.DirectionalLight(0x91adff, 0);
    this.moonLight.position.set(-58, 72, -48);
    scene.add(this.moonLight);

    this.applyQuality(quality);
  }

  getBaseIntensities() {
    const lowPower = Boolean(this.quality.lowPower);
    const shadows = Boolean(this.quality.shadows);
    return {
      hemisphere: lowPower ? 1.14 : 1.10,
      sun: shadows ? 1.72 : 1.38,
      fill: lowPower ? 0.44 : 0.34,
      rim: lowPower ? 0.16 : 0.25
    };
  }

  applyQuality(quality = {}) {
    this.quality = { ...this.quality, ...quality };
    const shadows = Boolean(this.quality.shadows);
    const requestedMapSize = shadows ? Math.max(256, Number(this.quality.shadowMapSize || 768)) : 0;
    this.sun.castShadow = shadows;
    if (shadows && requestedMapSize !== this.currentShadowMapSize) {
      this.sun.shadow.map?.dispose?.();
      this.sun.shadow.map = null;
      this.sun.shadow.mapSize.set(requestedMapSize, requestedMapSize);
      this.currentShadowMapSize = requestedMapSize;
    } else if (!shadows && this.currentShadowMapSize) {
      this.sun.shadow.map?.dispose?.();
      this.sun.shadow.map = null;
      this.currentShadowMapSize = 0;
    }
    this.applyTimeState();
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.applyTimeState();
  }

  setTimeState(state = {}) {
    this.timeState = state;
    this.applyTimeState();
  }

  applyTimeState() {
    const state = this.timeState;
    const base = this.getBaseIntensities();
    if (!state || !this.enabled) {
      this.hemisphere.intensity = base.hemisphere;
      this.sun.intensity = base.sun;
      this.fill.intensity = base.fill;
      this.rim.intensity = base.rim;
      this.moonLight.intensity = 0;
      return;
    }

    const daylight = Number(state.daylight || 0);
    const night = Number(state.nightStrength || 0);
    const progress = Number(state.segmentProgress || 0);
    const sunAngle = Math.PI * (0.06 + progress * 0.88);
    this.sun.position.set(Math.cos(sunAngle) * 105, 18 + Math.sin(sunAngle) * 112, 42);
    this.moonLight.position.copy(this.sun.position).multiplyScalar(-1);

    const dawnDusk = state.isNight ? 0 : Math.max(0, 1 - daylight);
    this.sun.color.copy(lerpColor(0xffd09a, 0xfff0c0, daylight));
    this.sun.intensity = state.isNight ? 0.015 : base.sun * (0.42 + daylight * 0.58);
    this.hemisphere.color.copy(lerpColor(0x899ddf, 0xfff2d2, daylight));
    this.hemisphere.groundColor.copy(lerpColor(0x17243a, 0x527248, daylight));
    this.hemisphere.intensity = state.isNight ? 0.42 + night * 0.32 : base.hemisphere * (0.70 + daylight * 0.30);
    this.fill.color.copy(lerpColor(0x536da8, 0xb9d9ff, daylight));
    this.fill.intensity = state.isNight ? 0.24 : base.fill + dawnDusk * 0.10;
    this.rim.color.copy(lerpColor(0xff6a49, 0xffc9a3, daylight));
    this.rim.intensity = state.isNight ? 0.02 : base.rim + dawnDusk * 0.28;
    this.moonLight.color.setHex(state.bloodMoon ? 0xff6048 : 0x8daaff);
    this.moonLight.intensity = state.isNight ? (state.bloodMoon ? 0.61 : 0.46 + night * 0.30) : 0;
  }

  update(deltaTime) {
    if (!this.enabled) return;
    this.time += deltaTime;
    this.applyTimeState();
    if (!this.timeState?.isNight) {
      const lightWave = Math.sin(this.time * 0.12) * 0.018;
      this.sun.intensity += lightWave;
    }
  }

  dispose() {
    this.sun.shadow.map?.dispose?.();
    for (const light of [this.hemisphere, this.sun, this.fill, this.rim, this.moonLight]) {
      this.scene?.remove(light);
    }
  }
}
