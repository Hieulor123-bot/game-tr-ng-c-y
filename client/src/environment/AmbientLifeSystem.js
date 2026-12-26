import * as THREE from 'three';

function seeded(index) {
  const value = Math.sin(index * 71.913 + 19.37) * 43758.5453;
  return value - Math.floor(value);
}

function viewportScale() {
  if (typeof window === 'undefined') return 360;
  const pixelRatio = Math.min(2, Number(window.devicePixelRatio) || 1);
  return Math.max(240, Math.min(900, window.innerHeight * pixelRatio)) * 0.5;
}

function createFireflyMaterial({ lowPower }) {
  return new THREE.ShaderMaterial({
    name: 'BloomFireflyTwinkleMaterial',
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(0xd9ff83) },
      uScale: { value: viewportScale() },
      uSize: { value: lowPower ? 0.25 : 0.34 }
    },
    vertexShader: `
      attribute float seed;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uScale;
      uniform float uSize;
      varying float vAlpha;
      varying float vTwinkle;

      void main() {
        float phase = seed * 6.28318530718;
        float slowWave = 0.5 + 0.5 * sin(uTime * (0.82 + seed * 1.28) + phase * 3.7);
        float sparkWave = 0.5 + 0.5 * sin(uTime * (2.65 + seed * 2.55) + phase * 11.0);
        float twinkle = smoothstep(0.18, 0.94, slowWave * 0.74 + sparkWave * 0.26);
        float blinkGate = smoothstep(0.05, 0.36, slowWave);

        vTwinkle = twinkle;
        vAlpha = uOpacity * mix(0.08, 1.0, twinkle) * blinkGate;

        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = max(
          1.0,
          uSize * uScale / max(1.0, -viewPosition.z) * mix(0.70, 1.65, twinkle)
        );
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying float vAlpha;
      varying float vTwinkle;

      void main() {
        float radius = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (radius > 1.0) discard;

        float halo = pow(max(0.0, 1.0 - radius), 2.15);
        float core = smoothstep(0.34, 0.0, radius);
        float alpha = (halo * 0.52 + core * 0.82) * vAlpha;
        if (alpha < 0.008) discard;

        vec3 brightColor = uColor * (0.72 + core * 0.72 + vTwinkle * 0.18);
        gl_FragColor = vec4(brightColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false
  });
}

export class AmbientLifeSystem {
  constructor(scene, quality = {}) {
    this.scene = scene;
    this.lowPower = Boolean(quality.lowPower || quality.softwareRenderer);
    this.time = 0;
    this.currentNight = false;
    this.nightBaseOpacity = 0;
    this.build();
  }

  build() {
    const count = this.lowPower ? 18 : 42;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = seeded(i * 3 + 1) * 96 - 48;
      positions[i * 3 + 1] = 0.8 + seeded(i * 3 + 2) * 3.2;
      positions[i * 3 + 2] = seeded(i * 3 + 3) * 92 - 42;
      seeds[i] = seeded(i + 411);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('basePosition', new THREE.BufferAttribute(positions.slice(), 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));

    this.dayMaterial = new THREE.PointsMaterial({
      color: 0xffdf72,
      size: this.lowPower ? 0.16 : 0.22,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      sizeAttenuation: true
    });
    this.nightMaterial = createFireflyMaterial({ lowPower: this.lowPower });

    this.dayPoints = new THREE.Points(geometry, this.dayMaterial);
    this.dayPoints.name = 'ambient-butterflies';
    this.nightPoints = new THREE.Points(geometry.clone(), this.nightMaterial);
    this.nightPoints.name = 'ambient-fireflies';
    this.nightPoints.visible = false;
    this.nightPoints.frustumCulled = false;
    this.scene.add(this.dayPoints, this.nightPoints);
  }

  setTimeState(state = {}) {
    const night = Boolean(state.isNight);
    this.currentNight = night;
    const strength = Number(state.nightStrength || 0);
    this.dayMaterial.opacity = night ? 0 : 0.55 + Number(state.daylight || 0) * 0.25;
    this.nightBaseOpacity = night ? 0.18 + strength * 0.72 : 0;
    this.dayPoints.visible = !night;
    this.nightPoints.visible = night;
    this.nightMaterial.uniforms.uOpacity.value = this.nightBaseOpacity;
    this.nightMaterial.uniforms.uColor.value.setHex(state.bloodMoon ? 0xff9b68 : 0xd9ff83);
  }

  update(deltaTime) {
    if (!Number.isFinite(deltaTime) || deltaTime <= 0) return;
    this.time += deltaTime;
    const points = this.currentNight ? this.nightPoints : this.dayPoints;
    const position = points.geometry.attributes.position;
    const basePosition = points.geometry.attributes.basePosition;
    const seeds = points.geometry.attributes.seed;
    for (let i = 0; i < position.count; i += 1) {
      const seed = seeds.getX(i);
      const base = seed * Math.PI * 2;
      // Animate around immutable anchors so particles cannot drift outside the farm.
      position.setX(i, basePosition.getX(i) + Math.sin(this.time * (0.22 + seed * 0.2) + base) * (0.28 + seed * 0.32));
      position.setY(i, Math.max(0.6, basePosition.getY(i) + Math.sin(this.time * (0.7 + seed) + base) * (0.12 + seed * 0.16)));
      position.setZ(i, basePosition.getZ(i) + Math.cos(this.time * (0.18 + seed * 0.15) + base) * (0.25 + seed * 0.28));
    }
    position.needsUpdate = true;
    if (this.currentNight) {
      this.nightMaterial.uniforms.uTime.value = this.time;
      this.nightMaterial.uniforms.uOpacity.value = this.nightBaseOpacity;
      this.nightMaterial.uniforms.uScale.value = viewportScale();
    }
  }

  dispose() {
    this.scene.remove(this.dayPoints, this.nightPoints);
    this.dayPoints.geometry.dispose();
    this.nightPoints.geometry.dispose();
    this.dayMaterial.dispose();
    this.nightMaterial.dispose();
  }
}
