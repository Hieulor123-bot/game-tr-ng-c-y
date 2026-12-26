import * as THREE from 'three';

const SKY_STOPS = {
    day: ['#3b92d1', '#83c8ec', '#f7dca8'],
    dawn: ['#37456e', '#e69b72', '#ffd6a1'],
    dusk: ['#222d58', '#d36f62', '#f3b36e'],
    night: ['#050817', '#101a3c', '#283150'],
    blood: ['#12040a', '#3a0c17', '#6f1d22']
};

function mixColor(a, b, t) {
    const ca = new THREE.Color(a);
    const cb = new THREE.Color(b);
    return `#${ca.lerp(cb, Math.min(1, Math.max(0, t))).getHexString()}`;
}

function drawMoonTexture(phaseIndex, bloodMoon = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    const glow = ctx.createRadialGradient(128, 128, 62, 128, 128, 116);
    glow.addColorStop(0, bloodMoon ? 'rgba(255,92,55,.28)' : 'rgba(210,228,255,.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 256, 256);

    ctx.save();
    ctx.beginPath();
    ctx.arc(128, 128, 70, 0, Math.PI * 2);
    ctx.clip();
    const base = ctx.createRadialGradient(105, 92, 8, 128, 128, 88);
    base.addColorStop(0, bloodMoon ? '#ffb08c' : '#fffde7');
    base.addColorStop(0.58, bloodMoon ? '#d84b36' : '#dce6ef');
    base.addColorStop(1, bloodMoon ? '#711520' : '#8f9eae');
    ctx.fillStyle = base;
    ctx.fillRect(48, 48, 160, 160);

    // Craters.
    const craterColor = bloodMoon ? 'rgba(78,8,18,.24)' : 'rgba(75,91,108,.18)';
    ctx.fillStyle = craterColor;
    [[92,95,12],[148,83,8],[161,139,14],[105,159,9],[130,120,6]].forEach(([x,y,r]) => {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    });

    // Eight deterministic visual phases. A dark disc slides over the lit disc.
    const phase = ((phaseIndex % 8) + 8) % 8;
    if (phase !== 4) {
        const shadow = bloodMoon ? '#26050b' : '#071020';
        ctx.fillStyle = shadow;
        if (phase === 0) {
            ctx.globalAlpha = 0.94;
            ctx.fillRect(48, 48, 160, 160);
        } else {
            const waxing = phase < 4;
            const distance = Math.abs(phase - 4) / 4;
            const shift = (waxing ? -1 : 1) * (36 + distance * 76);
            ctx.beginPath();
            ctx.arc(128 + shift, 128, 72, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
}


function drawSunTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const glow = ctx.createRadialGradient(128,128,24,128,128,120);
    glow.addColorStop(0,'rgba(255,255,230,1)');
    glow.addColorStop(.32,'rgba(255,221,105,.95)');
    glow.addColorStop(.68,'rgba(255,174,57,.28)');
    glow.addColorStop(1,'rgba(255,150,30,0)');
    ctx.fillStyle=glow; ctx.fillRect(0,0,256,256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
export class SkySystem {
    constructor(scene, resourceCache, quality = {}) {
        this.scene = scene;
        this.cache = resourceCache;
        this.quality = quality;
        this.lastGradientKey = '';
        this.lastMoonKey = '';
        this.init();
    }

    createGradientTexture(colors) {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 512;
        const context = canvas.getContext('2d');
        const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
        gradient.addColorStop(0, colors[0]);
        gradient.addColorStop(0.58, colors[1]);
        gradient.addColorStop(1, colors[2]);
        context.fillStyle = gradient;
        context.fillRect(0, 0, canvas.width, canvas.height);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
    }

    init() {
        this.skyTexture = this.createGradientTexture(SKY_STOPS.day);
        this.material = new THREE.MeshBasicMaterial({
            map: this.skyTexture,
            side: THREE.BackSide,
            fog: false,
            depthWrite: false
        });
        const geometry = this.cache.getGeometry('sky-sphere-v2', () => new THREE.SphereGeometry(260, 32, 20));
        this.mesh = new THREE.Mesh(geometry, this.material);
        this.mesh.name = 'sky';
        this.mesh.renderOrder = -1000;
        this.scene.add(this.mesh);

        const starCount = this.quality.lowPower ? 220 : 620;
        const starPositions = new Float32Array(starCount * 3);
        for (let i = 0; i < starCount; i += 1) {
            const y = 35 + Math.random() * 190;
            const angle = Math.random() * Math.PI * 2;
            const radius = 210 + Math.random() * 25;
            starPositions[i * 3] = Math.cos(angle) * radius;
            starPositions[i * 3 + 1] = y;
            starPositions[i * 3 + 2] = Math.sin(angle) * radius;
        }
        const starGeometry = new THREE.BufferGeometry();
        starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
        this.starMaterial = new THREE.PointsMaterial({
            color: 0xeaf3ff,
            size: this.quality.lowPower ? 0.65 : 0.85,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            fog: false,
            blending: THREE.AdditiveBlending
        });
        this.stars = new THREE.Points(starGeometry, this.starMaterial);
        this.stars.name = 'night-stars';
        this.scene.add(this.stars);

        this.moonTexture = drawMoonTexture(4, false);
        this.moonMaterial = new THREE.SpriteMaterial({
            map: this.moonTexture,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            fog: false
        });
        this.moon = new THREE.Sprite(this.moonMaterial);
        this.moon.name = 'moon';
        this.moon.scale.set(24, 24, 1);
        this.scene.add(this.moon);

        this.sunTexture = drawSunTexture();
        this.sunMaterial = new THREE.SpriteMaterial({ map: this.sunTexture, transparent: true, opacity: 1, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
        this.sun = new THREE.Sprite(this.sunMaterial);
        this.sun.name = 'sun';
        this.sun.scale.set(34, 34, 1);
        this.scene.add(this.sun);
    }

    updateGradient(state) {
        let target = SKY_STOPS.day;
        if (state.bloodMoon && state.isNight) target = SKY_STOPS.blood;
        else if (state.isNight) target = SKY_STOPS.night;
        else if (state.segmentProgress < 0.12) target = SKY_STOPS.dawn;
        else if (state.segmentProgress > 0.86) target = SKY_STOPS.dusk;

        const rawBlend = state.isNight ? state.nightStrength : Math.max(0.25, state.daylight);
        const blend = Math.round(rawBlend * 32) / 32;
        const colors = target.map((value, index) => mixColor(SKY_STOPS.day[index], value, state.isNight ? blend : (1 - state.daylight)));
        const key = colors.join('|');
        if (key === this.lastGradientKey) return;
        this.lastGradientKey = key;
        const next = this.createGradientTexture(colors);
        this.skyTexture.dispose();
        this.skyTexture = next;
        this.material.map = next;
        this.material.needsUpdate = true;
    }

    setTimeState(state = {}) {
        this.updateGradient(state);
        const night = Number(state.nightStrength || 0);
        this.starMaterial.opacity = night * (state.bloodMoon ? 0.5 : 0.92);
        this.stars.rotation.y = Number(state.cycleProgress || 0) * Math.PI * 2;

        const dayAngle = Math.PI * (0.08 + Number(state.segmentProgress || 0) * 0.84);
        this.sun.position.set(Math.cos(dayAngle) * 165, 48 + Math.sin(dayAngle) * 132, 105);
        this.sunMaterial.opacity = state.isNight ? 0 : Math.max(0.08, Number(state.daylight || 0));

        const moonAngle = Math.PI * (0.10 + Number(state.segmentProgress || 0) * 0.80);
        this.moon.position.set(
            Math.cos(moonAngle) * 150,
            55 + Math.sin(moonAngle) * 120,
            -120
        );
        this.moonMaterial.opacity = state.isNight ? 0.28 + night * 0.72 : 0;
        this.moon.scale.setScalar(state.bloodMoon ? 30 : 24);

        const moonKey = `${state.moonPhaseIndex || 0}:${Boolean(state.bloodMoon)}`;
        if (moonKey !== this.lastMoonKey) {
            this.lastMoonKey = moonKey;
            const next = drawMoonTexture(state.moonPhaseIndex || 0, Boolean(state.bloodMoon));
            this.moonTexture.dispose();
            this.moonTexture = next;
            this.moonMaterial.map = next;
            this.moonMaterial.needsUpdate = true;
        }
    }

    dispose() {
        this.scene.remove(this.mesh, this.stars, this.moon, this.sun);
        this.skyTexture?.dispose?.();
        this.moonTexture?.dispose?.();
        this.material?.dispose?.();
        this.starMaterial?.dispose?.();
        this.moonMaterial?.dispose?.();
        this.sunTexture?.dispose?.();
        this.sunMaterial?.dispose?.();
        this.stars?.geometry?.dispose?.();
    }
}
