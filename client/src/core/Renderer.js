import * as THREE from 'three';

const QUALITY_STORAGE_KEY = 'bloom.graphicsQuality';
const QUALITY_MODES = new Set(['auto', 'low', 'medium', 'high', 'ultra']);
const AUTO_SAMPLE_SECONDS = 2.2;
const AUTO_SHADOW_DISABLE_FPS = 42;
const AUTO_SHADOW_DISABLE_INTERVALS = 2;

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

function readGpuName(renderer) {
    try {
        const gl = renderer.getContext();
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        return String(debugInfo
            ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
            : gl.getParameter(gl.RENDERER) || '');
    } catch {
        return '';
    }
}

function readStoredQualityMode() {
    try {
        const value = window.localStorage?.getItem(QUALITY_STORAGE_KEY);
        return QUALITY_MODES.has(value) ? value : 'auto';
    } catch {
        return 'auto';
    }
}

function storeQualityMode(mode) {
    try {
        window.localStorage?.setItem(QUALITY_STORAGE_KEY, mode);
    } catch {
        // Storage can be unavailable in private/in-app browser contexts.
    }
}

export class Renderer {
    constructor(canvas) {
        const coarse = window.matchMedia?.('(pointer: coarse)')?.matches || navigator.maxTouchPoints > 0;
        const hardwareThreads = Number(navigator.hardwareConcurrency || 8);
        const deviceMemory = Number(navigator.deviceMemory || 8);

        this.instance = new THREE.WebGLRenderer({
            canvas,
            antialias: false,
            alpha: false,
            stencil: false,
            depth: true,
            precision: 'highp',
            powerPreference: 'high-performance',
            preserveDrawingBuffer: false
        });

        this.gpuName = readGpuName(this.instance);
        this.softwareRenderer = /swiftshader|llvmpipe|software|microsoft basic render/i.test(this.gpuName);
        this.lowPower = coarse || hardwareThreads <= 4 || deviceMemory <= 4 || this.softwareRenderer;
        this.shadowCapable = !this.lowPower && !this.softwareRenderer;
        this.pixelRatioMin = this.softwareRenderer ? 0.58 : (this.lowPower ? 0.7 : 0.85);
        this.pixelRatioCap = this.softwareRenderer ? 0.76 : (this.lowPower ? 1.0 : 1.35);
        this.autoShadows = this.shadowCapable;
        this.autoShadowMapSize = this.shadowCapable ? 1024 : 0;
        this.autoShadowSuppressed = false;
        this.qualityMode = 'auto';
        this.pixelRatio = this.getSafePixelRatio(Math.min(window.devicePixelRatio || 1, this.pixelRatioCap));
        this.quality = {
            mode: 'auto',
            lowPower: this.lowPower,
            softwareRenderer: this.softwareRenderer,
            shadows: this.autoShadows,
            shadowMapSize: this.autoShadowMapSize,
            pixelRatio: this.pixelRatio,
            gpuName: this.gpuName
        };

        this.frameTimeTotal = 0;
        this.frameCount = 0;
        this.qualityCheckElapsed = 0;
        this.goodIntervals = 0;
        this.slowIntervals = 0;
        this.lastWidth = 0;
        this.lastHeight = 0;
        this.lastAppliedPixelRatio = 0;

        this.instance.outputColorSpace = THREE.SRGBColorSpace;
        this.applyQualityMode(readStoredQualityMode(), { persist: false, resize: false });
        this.resize(true);

        console.info('[Bloom Performance]', {
            gpu: this.gpuName || 'unknown',
            mode: this.qualityMode,
            lowPower: this.lowPower,
            softwareRenderer: this.softwareRenderer,
            shadows: this.quality.shadows,
            pixelRatio: this.pixelRatio
        });
    }

    getSafePixelRatio(requested) {
        const viewportMax = Math.max(window.innerWidth || 1, window.innerHeight || 1);
        if(this.qualityMode==='ultra'){
            const gl=this.instance.getContext();
            const side=Math.min(3840,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
            return Math.min(Math.max(1,window.devicePixelRatio||1),side/viewportMax,
                Math.sqrt(8294400/(window.innerWidth*window.innerHeight)));
        }
        const maxRenderDimension = this.softwareRenderer ? 1280 : (this.lowPower ? 1920 : 2560);
        const dimensionCap = maxRenderDimension / viewportMax;
        return Math.min(dimensionCap, Math.max(0.35,Number(requested)||1));
    }

    getProfile(mode) {
        const devicePixelRatio = Number(window.devicePixelRatio || 1);
        if (mode === 'low') {
            return {
                pixelRatio: this.getSafePixelRatio(0.6),
                shadows: false,
                shadowMapSize: 0,
                shadowType: THREE.PCFShadowMap,
                toneMapping: THREE.LinearToneMapping,
                exposure: 1.0
            };
        }
        if (mode === 'medium') {
            return {
                pixelRatio: this.getSafePixelRatio(Math.min(1, devicePixelRatio)),
                shadows: this.shadowCapable,
                shadowMapSize: this.shadowCapable ? 768 : 0,
                shadowType: THREE.PCFShadowMap,
                toneMapping: this.lowPower ? THREE.LinearToneMapping : THREE.ACESFilmicToneMapping,
                exposure: this.lowPower ? 1.0 : 1.03
            };
        }
        if (mode === 'ultra' || mode === 'high') {
            return {
                pixelRatio: this.getSafePixelRatio(Math.min(this.pixelRatioCap, 1.35, devicePixelRatio)),
                shadows: this.shadowCapable,
                shadowMapSize: this.shadowCapable ? (mode==='ultra'?2048:1024) : 0,
                shadowType: THREE.PCFSoftShadowMap,
                toneMapping: this.lowPower ? THREE.LinearToneMapping : THREE.ACESFilmicToneMapping,
                exposure: this.lowPower ? 1.0 : 1.05
            };
        }
        return {
            pixelRatio: this.getSafePixelRatio(clamp(this.pixelRatio, this.pixelRatioMin, this.pixelRatioCap)),
            shadows: this.autoShadows && !this.autoShadowSuppressed,
            shadowMapSize: this.autoShadows && !this.autoShadowSuppressed ? this.autoShadowMapSize : 0,
            shadowType: THREE.PCFSoftShadowMap,
            toneMapping: this.lowPower ? THREE.LinearToneMapping : THREE.ACESFilmicToneMapping,
            exposure: this.lowPower ? 1.0 : 1.05
        };
    }

    updateReducedEffectsClass() {
        document.documentElement.classList.toggle(
            'reduced-render-effects',
            this.qualityMode === 'low' || this.lowPower || this.softwareRenderer || this.autoShadowSuppressed
        );
    }

    applyQualityMode(mode, { persist = true, resize = true } = {}) {
        const safeMode = QUALITY_MODES.has(mode) ? mode : 'auto';
        this.qualityMode = safeMode;
        this.autoShadowSuppressed = false;
        const profile = this.getProfile(safeMode);

        this.pixelRatio = profile.pixelRatio;
        this.instance.toneMapping = profile.toneMapping;
        this.instance.toneMappingExposure = profile.exposure;
        this.instance.shadowMap.enabled = profile.shadows;
        this.instance.shadowMap.type = profile.shadowType;

        Object.assign(this.quality, {
            mode: safeMode,
            shadows: profile.shadows,
            shadowMapSize: profile.shadowMapSize,
            pixelRatio: this.pixelRatio
        });

        document.documentElement.dataset.graphicsQuality = safeMode;
        this.updateReducedEffectsClass();

        this.frameTimeTotal = 0;
        this.frameCount = 0;
        this.qualityCheckElapsed = 0;
        this.goodIntervals = 0;
        this.slowIntervals = 0;

        if (persist) storeQualityMode(safeMode);
        if (resize) this.resize(true);
        return { ...this.quality };
    }

    setQualityMode(mode) {
        return this.applyQualityMode(mode);
    }

    suppressAutoShadows(averageFps) {
        if (this.qualityMode !== 'auto' || !this.instance.shadowMap.enabled) return false;
        this.autoShadowSuppressed = true;
        this.instance.shadowMap.enabled = false;
        this.quality.shadows = false;
        this.quality.shadowMapSize = 0;
        this.updateReducedEffectsClass();
        console.info(`[Bloom Performance] FPS ${averageFps.toFixed(0)} → tắt shadow tự động`);
        return true;
    }

    trackFrame(deltaTime) {
        if (this.qualityMode !== 'auto') return null;
        if(window.game?.gameLoop?.limit===30)return null;
        if (!Number.isFinite(deltaTime) || deltaTime <= 0) return null;
        this.frameTimeTotal += deltaTime;
        this.frameCount += 1;
        this.qualityCheckElapsed += deltaTime;
        if (this.qualityCheckElapsed < AUTO_SAMPLE_SECONDS || this.frameCount < 20) return null;

        const averageFps = this.frameCount / Math.max(this.frameTimeTotal, 0.001);
        let nextRatio = this.pixelRatio;
        let qualityChanged = false;

        if (averageFps < AUTO_SHADOW_DISABLE_FPS) {
            this.slowIntervals += 1;
            this.goodIntervals = 0;
        } else {
            this.slowIntervals = 0;
        }

        if (averageFps < 38 && this.pixelRatio > this.pixelRatioMin) {
            nextRatio = Math.max(this.pixelRatioMin, this.pixelRatio - 0.1);
            this.goodIntervals = 0;
        } else if (averageFps > 56 && this.pixelRatio < this.pixelRatioCap && !this.autoShadowSuppressed) {
            this.goodIntervals += 1;
            if (this.goodIntervals >= 3) {
                nextRatio = Math.min(this.pixelRatioCap, this.pixelRatio + 0.08);
                this.goodIntervals = 0;
            }
        } else if (averageFps <= 56) {
            this.goodIntervals = 0;
        }

        if (this.slowIntervals >= AUTO_SHADOW_DISABLE_INTERVALS) {
            qualityChanged = this.suppressAutoShadows(averageFps) || qualityChanged;
            this.slowIntervals = 0;
        }

        this.frameTimeTotal = 0;
        this.frameCount = 0;
        this.qualityCheckElapsed = 0;

        nextRatio = this.getSafePixelRatio(nextRatio);
        if (Math.abs(nextRatio - this.pixelRatio) >= 0.04) {
            this.pixelRatio = nextRatio;
            this.quality.pixelRatio = nextRatio;
            this.resize(true);
            qualityChanged = true;
            console.info(`[Bloom Performance] FPS ${averageFps.toFixed(0)} → DPR ${this.pixelRatio.toFixed(2)}`);
        }

        return qualityChanged ? { ...this.quality } : null;
    }

    resize(force = false) {
        const width = Math.max(1, window.innerWidth || 1);
        const height = Math.max(1, window.innerHeight || 1);
        const safeRatio = this.getSafePixelRatio(this.pixelRatio);
        this.pixelRatio = safeRatio;
        this.quality.pixelRatio = safeRatio;

        const ratioChanged = Math.abs(this.lastAppliedPixelRatio - safeRatio) > 0.001;
        const sizeChanged = this.lastWidth !== width || this.lastHeight !== height;
        if (!force && !ratioChanged && !sizeChanged) return;

        this.instance.setDrawingBufferSize(width,height,safeRatio);
        this.instance.setViewport(0,0,width,height);
        this.lastAppliedPixelRatio = safeRatio;
        this.lastWidth = width;
        this.lastHeight = height;
    }

    render(scene, camera) {
        this.instance.render(scene, camera);
    }

    dispose() {
        this.instance.dispose();
    }
}
