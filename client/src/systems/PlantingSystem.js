import * as THREE from 'three';
import { apiClient } from '../services/ApiClient.js';
import { getCropVisual } from '../data/cropVisuals.js';
import { CropModelBuilder } from './CropModelBuilder.js';

const INTERACTION_DISTANCE = 8.5;
const CONTEXT_HARVEST_DISTANCE = 7.5;
const UPDATE_INTERVAL_MS = 250;
const CROP_DETAIL_DISTANCE_SQ = 42 * 42;
const READY_REFRESH_COOLDOWN_MS = 1200;

// Per-crop presentation scale. The old fitter hard-capped every procedural
// model at 1x, even though a 4.8-unit plot has enough room for much larger
// silhouettes. These profiles make mature crops readable from the normal
// mobile camera while the final fit still respects plot width/depth/height.
const CROP_SIZE_PROFILES = Object.freeze({
    carrot: Object.freeze({ baseScale: 1.75 }),
    wheat: Object.freeze({ baseScale: 2.35 }),
    cabbage: Object.freeze({ baseScale: 1.75 }),
    corn: Object.freeze({ baseScale: 1.8 }),
    tomato: Object.freeze({ baseScale: 1.95 }),
    watermelon: Object.freeze({ baseScale: 1.8 }),
    pineapple: Object.freeze({ baseScale: 1.95 }),
    grape: Object.freeze({ baseScale: 1.35 })
});

const CROP_PHASE_SCALE = Object.freeze({
    1: 0.82,
    2: 0.92,
    3: 1,
    4: 1.08
});

function emitToast(type, message) {
    window.dispatchEvent(new CustomEvent('bloom-toast', { detail: { type, message } }));
}

function normalizePlot(plot = {}) {
    return {
        id: String(plot.id || ''),
        status: String(plot.status || 'empty'),
        seedType: plot.seedType ? String(plot.seedType) : null,
        wateredAt:Number(plot.wateredAt||0),
        plantedAt: Number(plot.plantedAt || 0),
        growMs: Math.max(0, Number(plot.growMs || 0)),
        mutation: plot.mutation || null,
        fruits: Array.isArray(plot.fruits) ? plot.fruits : [],
        gearEffects: plot.gearEffects || null,
        harvestCount: Math.max(0, Number(plot.harvestCount || 0)),
        maxHarvests: Math.max(0, Number(plot.maxHarvests || 0))
    };
}

function formatRemaining(ms) {
    const seconds = Math.max(1, Math.ceil(Number(ms || 0) / 1000));
    if (seconds < 60) return `${seconds} giây`;
    const minutes = Math.ceil(seconds / 60);
    return `${minutes} phút`;
}

export class PlantingSystem {
    constructor({ camera, plots, player, hotbar, cache, cropAnimator, getCropMeta, onFarmDataChanged, onFarmSnapshot, getActiveGear, clearActiveGear } = {}) {
        if (!camera || !Array.isArray(plots)) throw new Error('PLANTING_SYSTEM_ARGUMENTS_REQUIRED');
        this.camera = camera;
        this.plots = plots;
        this.player = player;
        this.hotbar = hotbar;
        this.cache = cache;
        this.cropAnimator = cropAnimator || null;
        this.getCropMeta = typeof getCropMeta === 'function' ? getCropMeta : ((id) => ({ id, name: id }));
        this.onFarmDataChanged = typeof onFarmDataChanged === 'function' ? onFarmDataChanged : null;
        this.onFarmSnapshot = typeof onFarmSnapshot === 'function' ? onFarmSnapshot : null;
        this.getActiveGear = typeof getActiveGear === 'function' ? getActiveGear : (() => null);
        this.clearActiveGear = typeof clearActiveGear === 'function' ? clearActiveGear : (() => {});

        this.raycaster = new THREE.Raycaster();
        this.pointer = new THREE.Vector2();
        this.plotWorldPosition = new THREE.Vector3();
        this.contextWorldPosition = new THREE.Vector3();
        this.cropBounds = new THREE.Box3();
        this.cropSize = new THREE.Vector3();
        this.cropWorldPosition = new THREE.Vector3();
        this.stateByPlot = new Map();
        this.visualByPlot = new Map();
        this.visualRevision = 0;
        this.plotById = new Map(this.plots.map((plot) => [String(plot.userData?.id || ''), plot]));
        this.surface = document.getElementById('cameraTouchZone') || document.getElementById('gameCanvas');
        this.pendingPlotId = '';
        this.lastVisualUpdate = 0;
        this.serverClockOffsetMs = 0;
        this.serverClockReady = false;
        this.readyRefreshInFlight = null;
        this.lastReadyRefreshAt = 0;
        this.disposed = false;

        // Initialize crop model builder for procedural 3D crop visuals
        this.modelBuilder = new CropModelBuilder();

        // Crops that use the new procedural model system
        this.proceduralCrops = new Set(['carrot', 'wheat', 'cabbage', 'corn', 'tomato', 'watermelon', 'pineapple', 'grape']);

        this.boundWorldTap = (event) => this.onWorldTap(event);
        window.addEventListener('bloom-world-tap', this.boundWorldTap);
    }


    syncServerTime(serverTime) {
        const numeric = Number(serverTime);
        if (!Number.isFinite(numeric) || numeric <= 0) return this.serverClockOffsetMs;
        const sampledOffset = numeric - Date.now();
        // Use the first sample immediately; later samples are lightly smoothed so
        // network jitter does not make the crop countdown jump back and forth.
        this.serverClockOffsetMs = this.serverClockReady
            ? this.serverClockOffsetMs * 0.75 + sampledOffset * 0.25
            : sampledOffset;
        this.serverClockReady = true;
        return this.serverClockOffsetMs;
    }

    getServerNow() {
        return Date.now() + this.serverClockOffsetMs;
    }

    async refreshFarmSnapshot({ silent = true } = {}) {
        if (this.disposed) return null;
        if (this.readyRefreshInFlight) return this.readyRefreshInFlight;
        this.lastReadyRefreshAt = performance.now();
        this.readyRefreshInFlight = (async () => {
            try {
                const result = await apiClient.getFarmState();
                if (this.disposed) return null;
                this.syncServerTime(result?.serverTime);
                if (Array.isArray(result?.garden)) this.syncGarden(result.garden);
                this.onFarmSnapshot?.(result, { source: 'farm-refresh' });
                return result;
            } catch (error) {
                if (!silent && !this.disposed) {
                    emitToast('error', error?.message || 'Không thể đồng bộ trạng thái cây.');
                }
                return null;
            } finally {
                this.readyRefreshInFlight = null;
            }
        })();
        return this.readyRefreshInFlight;
    }

    maybeRefreshReadyPlots(now = this.getServerNow()) {
        if (this.disposed || this.readyRefreshInFlight) return;
        if (performance.now() - this.lastReadyRefreshAt < READY_REFRESH_COOLDOWN_MS) return;
        for (const state of this.stateByPlot.values()) {
            if (!state?.seedType || !['growing', 'fruit_cooldown'].includes(state.status)) continue;
            const readyAt = Number(state.plantedAt || 0) + Number(state.growMs || 0);
            if (readyAt > 0 && now >= readyAt) {
                void this.refreshFarmSnapshot({ silent: true });
                return;
            }
        }
    }

    syncGarden(garden = []) {
        this.visualRevision++;
        const incoming = new Map((Array.isArray(garden) ? garden : []).map((plot) => {
            const normalized = normalizePlot(plot);
            return [normalized.id, normalized];
        }));

        this.stateByPlot = incoming;
        const now = this.getServerNow();
        for (const plotMesh of this.plots) {
            const id = String(plotMesh.userData?.id || '');
            const state = incoming.get(id) || normalizePlot({ id });
            const current = this.visualByPlot.get(id);
            const type = String(state.seedType || '').toLowerCase();
            const shouldBeEmpty = !type || state.status === 'empty';

            plotMesh.userData.plotState = state;
            this._syncPlotSoil(plotMesh, state);

            if (shouldBeEmpty) {
                if (current) this.renderPlot(plotMesh, state);
                continue;
            }

            const procedural = this.proceduralCrops.has(type);
            const canReuse = current
                && current.userData?.cropType === type
                && Boolean(current.userData?.procedural) === procedural;

            if (!canReuse) {
                this.renderPlot(plotMesh, state);
                continue;
            }

            if (procedural) {
                const activeGroup = this._syncProceduralGroup(id, current, state, now);
                this.updateCropDetailLevel(activeGroup);
            } else {
                this.updatePlotVisual(state, current, now);
                this.updateCropDetailLevel(current);
            }
        }
    }

    mergePlot(plot) {
        this.visualRevision++;
        const normalized = normalizePlot(plot);
        if (!normalized.id) return;
        this.stateByPlot.set(normalized.id, normalized);

        const plotMesh = this.plotById.get(normalized.id);
        if (!plotMesh) return;

        const current = this.visualByPlot.get(normalized.id);
        const type = String(normalized.seedType || '').toLowerCase();
        const shouldBeEmpty = !type || normalized.status === 'empty';
        const procedural = this.proceduralCrops.has(type);
        const canReuse = current
            && !shouldBeEmpty
            && current.userData?.cropType === type
            && Boolean(current.userData?.procedural) === procedural;

        plotMesh.userData.plotState = normalized;
        this._syncPlotSoil(plotMesh, normalized);
        if (!canReuse) {
            this.renderPlot(plotMesh, normalized);
            return;
        }

        if (procedural) {
            const activeGroup = this._syncProceduralGroup(normalized.id, current, normalized, this.getServerNow());
            this.updateCropDetailLevel(activeGroup);
        } else {
            this.updatePlotVisual(normalized, current, Date.now());
            this.updateCropDetailLevel(current);
        }
    }

    _getGrowthProgress(state, now = Date.now()) {
        if (state.status === 'growing') {
            if (state.growMs <= 0) return 0.08;
            return THREE.MathUtils.clamp((now - state.plantedAt) / state.growMs, 0.08, 1);
        }
        // A perennial crop in fruit cooldown keeps its mature body. Only the
        // fruit regrows, so the plant must not visually collapse into a seedling.
        if (state.status === 'fruit_cooldown' || state.status === 'fruit_ready' || state.status === 'withered') return 1;
        return 1;
    }

    _getVisualPhase(state, now = Date.now()) {
        if (state.status === 'fruit_ready' || state.status === 'fruit_cooldown' || state.status === 'withered') return 4;
        const progress = this._getGrowthProgress(state, now);
        return this.modelBuilder.getPhase(state.seedType, progress * 100);
    }

    _stampProceduralGroup(group, state, phase) {
        group.name = `crop-${state.id}`;
        group.userData.plotId = state.id;
        group.userData.cropType = String(state.seedType || '').toLowerCase();
        group.userData.procedural = true;
        group.userData.currentPhase = phase;
        return group;
    }

    _registerCropWind(group, state, phase) {
        this.cropAnimator?.registerCrop?.(group, {
            cropType: String(state?.seedType || '').toLowerCase(),
            phase,
            plotId: state?.id || group?.userData?.plotId || ''
        });
    }

    _unregisterCropWind(group) {
        if (group) {
            this.cropAnimator?.unregisterCrop?.(group);
            group.traverse(m=>{if(m.isInstancedMesh)m.dispose()});
        }
    }

    _applyProceduralScale(group, progress) {
        const fitScale = Math.max(0.12, Number(group.userData.plotFitScale || 1));
        // Phase-specific geometry already carries most of the visible growth.
        // Keep only a subtle continuous scale so phase transitions do not pop.
        const stageScale = 0.92 + THREE.MathUtils.clamp(progress, 0.08, 1) * 0.08;
        const nextScale = fitScale * stageScale;
        if (Math.abs(Number(group.userData.appliedScale || 0) - nextScale) < 0.0005) return false;
        group.scale.setScalar(nextScale);
        group.userData.appliedScale = nextScale;
        this._alignCropToGround(group);
        return true;
    }

    _captureGroundMinY(group) {
        if (!group?.parent) return null;
        const scaleY = Math.max(Math.abs(Number(group.scale?.y || 1)), 0.0001);
        group.position.y = 0;
        group.updateWorldMatrix(true, true);
        this.cropBounds.setFromObject(group);
        const anchorWorldY = group.parent.getWorldPosition(this.cropWorldPosition).y;
        const groundMinY = (this.cropBounds.min.y - anchorWorldY) / scaleY;
        if (!Number.isFinite(groundMinY)) return null;
        group.userData.groundMinY = groundMinY;
        return groundMinY;
    }

    _alignCropToGround(group) {
        if (!group?.parent) {
            if (group) group.position.y = 0.02;
            return;
        }
        let groundMinY = Number(group.userData.groundMinY);
        if (!Number.isFinite(groundMinY)) groundMinY = this._captureGroundMinY(group);
        const scaleY = Number(group.scale?.y || 1);
        group.position.y = Number.isFinite(groundMinY) ? 0.02 - groundMinY * scaleY : 0.02;
        group.updateWorldMatrix(true, true);
    }

    _syncProceduralFruitVisibility(group, state) {
        const hideFruit = state.status === 'fruit_cooldown' || state.status === 'withered';
        if (!Array.isArray(group.userData.fruitVisibilityNodes)) {
            const nodes = [];
            group.traverse((child) => {
                const name = String(child.name || '').toLowerCase();
                if (name.includes('fruit') || name.includes('berries') || name.includes('pineapple-eyes') || name.includes('grape-cluster-stems') || name.includes('watermelon-stripes')) {
                    nodes.push(child);
                }
            });
            group.userData.fruitVisibilityNodes = nodes;
        }
        if (group.userData.fruitHidden === hideFruit) return;
        group.userData.fruitHidden = hideFruit;
        for (const child of group.userData.fruitVisibilityNodes) child.visible = !hideFruit;
    }

    _fitProceduralCrop(group, plotMesh, progress) {
        group.scale.setScalar(1);
        group.position.y = 0;
        group.userData.appliedScale = 0;
        group.updateWorldMatrix(true, true);
        this.cropBounds.setFromObject(group);
        this.cropBounds.getSize(this.cropSize);
        const anchorWorldY = group.parent?.getWorldPosition?.(this.cropWorldPosition)?.y;
        if (Number.isFinite(anchorWorldY)) {
            group.userData.groundMinY = this.cropBounds.min.y - anchorWorldY;
        }

        const clearance = Math.max(1, Number(plotMesh?.userData?.cropClearance || 4.35));
        const maxHeight = Math.max(1, Number(plotMesh?.userData?.maxCropHeight || 5.4));
        const width = Math.max(this.cropSize.x, 0.001);
        const depth = Math.max(this.cropSize.z, 0.001);
        const height = Math.max(this.cropSize.y, 0.001);
        const cropType = String(group.userData.cropType || '').toLowerCase();
        const profile = CROP_SIZE_PROFILES[cropType] || { baseScale: 1.45 };
        const phase = THREE.MathUtils.clamp(Math.floor(Number(group.userData.currentPhase || 1)), 1, 4);
        const desiredScale = Math.max(0.12, Number(profile.baseScale || 1.45))
            * Number(CROP_PHASE_SCALE[phase] || 1);
        const fitCeiling = Math.min(clearance / width, clearance / depth, maxHeight / height);

        // Allow crops to grow beyond their authored 1x dimensions. The plot
        // fit ceiling remains authoritative, so larger models cannot spill
        // outside a bed or exceed the configured crop height.
        group.userData.plotFitScale = THREE.MathUtils.clamp(
            Math.min(desiredScale, fitCeiling),
            0.12,
            3.2
        );
        group.userData.desiredVisualScale = desiredScale;
        this._applyProceduralScale(group, progress);
    }

    _syncPlotSoil(plotMesh, state) {
        const isWatered = state.seedType && state.wateredAt;
        const soilMat = this.cache.getMaterial('farm-standalone-soil-mat-v184', { color: 0x5f402f, roughness: 1 });
        const wateredMat = this.cache.getMaterial('farm-standalone-soil-watered-mat', { color: 0x3d2b20, roughness: 0.48 });
        
        if (plotMesh.material !== (isWatered ? wateredMat : soilMat)) {
            plotMesh.material = isWatered ? wateredMat : soilMat;
        }
    }

    _syncProceduralGroup(plotId, group, state, now = Date.now()) {
        const progress = this._getGrowthProgress(state, now);
        const newPhase = this._getVisualPhase(state, now);

        const plotMesh = this.plotById.get(plotId);
        if (plotMesh) this._syncPlotSoil(plotMesh, state);

        if (group.userData.currentPhase === newPhase) {
            this._applyProceduralScale(group, progress);
            this._syncProceduralFruitVisibility(group, state);
            return group;
        }

        const anchor = group.parent;
        if (!anchor || !plotMesh) return group;
        const newGroup = this.modelBuilder.buildCropModel(state.seedType, newPhase);
        if (!newGroup) return group;

        this._stampProceduralGroup(newGroup, state, newPhase);
        this._unregisterCropWind(group);
        anchor.remove(group);
        anchor.add(newGroup);
        this._fitProceduralCrop(newGroup, plotMesh, progress);
        this._syncProceduralFruitVisibility(newGroup, state);
        this._registerCropWind(newGroup, state, newPhase);
        this.visualByPlot.set(plotId, newGroup);
        this.visualRevision++;
        return newGroup;
    }

    _renderProceduralCrop(plotMesh, anchor, state) {
        const type = String(state.seedType || '').toLowerCase();
        if (!this.proceduralCrops.has(type)) return false;

        const now = this.getServerNow();
        const progress = this._getGrowthProgress(state, now);
        const phase = this._getVisualPhase(state, now);
        const group = this.modelBuilder.buildCropModel(state.seedType, phase);
        if (!group) return false;

        this._stampProceduralGroup(group, state, phase);

        // One detailed plant per standalone slot; repeated leaves/stems inside the
        // plant use InstancedMesh so the 64-plot farm stays close to baseline cost.
        anchor.add(group);
        this._fitProceduralCrop(group, plotMesh, progress);
        this._syncProceduralFruitVisibility(group, state);
        this._registerCropWind(group, state, phase);
        this.visualByPlot.set(state.id, group);
        this.visualRevision++;
        return true;
    }

    renderPlot(plotMesh, state) {
        const anchor = plotMesh.getObjectByName('cropAnchor');
        if (!anchor) return;
        const current = this.visualByPlot.get(state.id);
        this._unregisterCropWind(current);
        anchor.clear();
        this.visualByPlot.delete(state.id);
        this.visualRevision++;
        plotMesh.userData.plotState = state;
        this._syncPlotSoil(plotMesh, state);

        if (!state.seedType || state.status === 'empty') {
            delete plotMesh.userData.cropName;
            return;
        }

        // Try procedural crop model first
        if (this._renderProceduralCrop(plotMesh, anchor, state)) {
            plotMesh.userData.cropName = this.getCropMeta(state.seedType)?.name || state.seedType;
            return;
        }

        // Fallback: legacy generic crop model for other crops
        const visual = getCropVisual(state.seedType);
        const crop = this.getCropMeta(state.seedType);
        const group = new THREE.Group();
        group.name = `crop-${state.id}`;
        group.userData.plotId = state.id;
        group.userData.cropType = String(state.seedType || '').toLowerCase();
        group.userData.procedural = false;

        const stemGeometry = this.cache.getGeometry('crop-stem-small-v183', () => new THREE.CylinderGeometry(0.09, 0.12, 1.05, 6));
        const leafGeometry = this.cache.getGeometry('crop-leaf-small-v183', () => new THREE.SphereGeometry(0.31, 7, 5));
        const fruitGeometry = this.cache.getGeometry('crop-fruit-small-v183', () => new THREE.SphereGeometry(0.38, 8, 6));
        const carrotGeometry = this.cache.getGeometry('crop-carrot-small-v183', () => new THREE.ConeGeometry(0.31, 0.82, 8));
        const flowerGeometry = this.cache.getGeometry('crop-flower-small-v183', () => new THREE.CylinderGeometry(0.38, 0.38, 0.16, 10));

        const stemMaterial = this.cache.getMaterial('crop-stem-mat-v183', { color: 0x4f7f43, roughness: 0.92 });
        const leafMaterial = this.cache.getMaterial(`crop-leaf-v183-${state.seedType}`, {
            color: visual.color,
            roughness: 0.88
        });
        const fruitMaterial = this.cache.getMaterial(`crop-fruit-v183-${state.seedType}`, {
            color: visual.color,
            roughness: 0.72
        });

        const stem = new THREE.Mesh(stemGeometry, stemMaterial);
        stem.position.y = 0.55;
        stem.castShadow = true;
        group.add(stem);

        const leafA = new THREE.Mesh(leafGeometry, leafMaterial);
        leafA.scale.set(1.25, 0.34, 0.58);
        leafA.position.set(-0.24, 0.63, 0);
        leafA.rotation.z = -0.55;
        group.add(leafA);

        const leafB = new THREE.Mesh(leafGeometry, leafMaterial);
        leafB.scale.set(1.12, 0.32, 0.54);
        leafB.position.set(0.24, 0.82, 0.03);
        leafB.rotation.z = 0.58;
        group.add(leafB);

        let fruit;
        if (state.seedType === 'carrot') {
            fruit = new THREE.Mesh(carrotGeometry, fruitMaterial);
            fruit.rotation.x = Math.PI;
            fruit.position.y = 0.28;
        } else if (state.seedType === 'sunflower') {
            fruit = new THREE.Mesh(flowerGeometry, fruitMaterial);
            fruit.rotation.x = Math.PI / 2;
            fruit.position.y = 1.18;
        } else {
            fruit = new THREE.Mesh(fruitGeometry, fruitMaterial);
            fruit.scale.set(1, 0.9, 1);
            fruit.position.y = 1.02;
        }
        fruit.castShadow = true;
        group.add(fruit);
        group.userData.detailMeshes = [stem, leafA, leafB];
        group.userData.detailVisible = true;

        anchor.add(group);

        // Fit every crop model into its standalone slot once at creation time.
        group.position.y = 0;
        group.scale.setScalar(1);
        group.updateWorldMatrix(true, true);
        this.cropBounds.setFromObject(group);
        this.cropBounds.getSize(this.cropSize);
        const anchorWorldY = group.parent?.getWorldPosition?.(this.cropWorldPosition)?.y;
        if (Number.isFinite(anchorWorldY)) {
            group.userData.groundMinY = this.cropBounds.min.y - anchorWorldY;
        }
        group.userData.appliedScale = 0;
        const clearance = Math.max(1, Number(plotMesh.userData.cropClearance || 4.35));
        const maxHeight = Math.max(1, Number(plotMesh.userData.maxCropHeight || 5.4));
        const width = Math.max(this.cropSize.x, 0.001);
        const depth = Math.max(this.cropSize.z, 0.001);
        const height = Math.max(this.cropSize.y, 0.001);
        group.userData.plotFitScale = THREE.MathUtils.clamp(
            Math.min(1, clearance / width, clearance / depth, maxHeight / height),
            0.12,
            1
        );

        this.visualByPlot.set(state.id, group);
        this.visualRevision++;
        this.updatePlotVisual(state, group, this.getServerNow());
        plotMesh.userData.cropName = crop?.name || state.seedType;
    }

    update(now = this.getServerNow()) {
        if (now - this.lastVisualUpdate < UPDATE_INTERVAL_MS) return;
        this.lastVisualUpdate = now;

        for (const [plotId, group] of this.visualByPlot.entries()) {
            const state = this.stateByPlot.get(plotId);
            if (!state) continue;

            let activeGroup = group;
            if (group.userData.procedural) {
                activeGroup = this._syncProceduralGroup(plotId, group, state, now);
            } else {
                this.updatePlotVisual(state, group, now);
            }

            this.updateCropDetailLevel(activeGroup);
        }
        this.maybeRefreshReadyPlots(now);
    }

    updatePlotVisual(state, group, now) {
        let progress = 1;
        if (state.status === 'growing') {
            progress = state.growMs > 0 ? (now - state.plantedAt) / state.growMs : 0;
        }
        progress = THREE.MathUtils.clamp(progress, 0.08, 1);
        const growthScale = 0.22 + progress * 0.78;
        const fitScale = Math.max(0.12, Number(group.userData.plotFitScale || 1));
        const nextScale = growthScale * fitScale;
        if (Math.abs(Number(group.userData.appliedScale || 0) - nextScale) < 0.0005) return;
        group.scale.setScalar(nextScale);
        group.userData.appliedScale = nextScale;
        this._alignCropToGround(group);
    }


    updateCropDetailLevel(group) {
        const detailMeshes = group?.userData?.detailMeshes;
        if (!Array.isArray(detailMeshes) || detailMeshes.length === 0 || !this.camera?.position) return;
        group.getWorldPosition(this.cropWorldPosition);
        const detailVisible = this.camera.position.distanceToSquared(this.cropWorldPosition) <= CROP_DETAIL_DISTANCE_SQ;
        group.userData.windVisible = detailVisible;
        if (detailVisible === group.userData.detailVisible) return;
        group.userData.detailVisible = detailVisible;
        for (const mesh of detailMeshes) mesh.visible = detailVisible;
    }

    isStateHarvestReady(state, now = this.getServerNow()) {
        if (!state?.seedType) return false;
        if (state.status === 'fruit_ready') return true;
        if (!['growing', 'fruit_cooldown'].includes(state.status)) return false;
        const readyAt = Number(state.plantedAt || 0) + Number(state.growMs || 0);
        return readyAt > 0 && now >= readyAt;
    }

    getContextAction() {
        if (this.disposed || this.pendingPlotId || !this.player?.position) return null;
        const now = this.getServerNow();
        let nearest = null;
        let nearestDistanceSq = CONTEXT_HARVEST_DISTANCE * CONTEXT_HARVEST_DISTANCE;

        for (const [plotId, state] of this.stateByPlot.entries()) {
            if (!this.isStateHarvestReady(state, now)) continue;
            const plotMesh = this.plotById.get(plotId);
            if (!plotMesh) continue;
            plotMesh.getWorldPosition(this.contextWorldPosition);
            const dx = this.player.position.x - this.contextWorldPosition.x;
            const dz = this.player.position.z - this.contextWorldPosition.z;
            const distanceSq = dx * dx + dz * dz;
            if (distanceSq > nearestDistanceSq) continue;

            const crop = this.getCropMeta(state.seedType);
            nearestDistanceSq = distanceSq;
            nearest = {
                id: `crop:${plotId}`,
                type: 'crop-harvest',
                plotId,
                x: this.contextWorldPosition.x,
                y: this.contextWorldPosition.y,
                z: this.contextWorldPosition.z,
                promptY: this.contextWorldPosition.y + 2.35,
                radius: CONTEXT_HARVEST_DISTANCE,
                distanceSq,
                label: `Nhặt ${crop?.name || state.seedType}`,
                buttonLabel: 'NHẶT'
            };
        }
        return nearest;
    }

    async activateContextAction(action) {
        const plotId = String(action?.plotId || '');
        if (!plotId || this.pendingPlotId) return false;
        const state = this.stateByPlot.get(plotId);
        if (!state || !this.isStateHarvestReady(state)) return false;

        const activeGear = this.getActiveGear();
        if (state.status === 'fruit_ready' && activeGear === 'heavy_water_can') {
            await this.applyHeavyWater(plotId, state);
            return true;
        }

        if (activeGear === 'heavy_water_can') {
            await this.refreshFarmSnapshot({ silent: false });
            const refreshedState = this.stateByPlot.get(plotId);
            if (refreshedState?.status === 'fruit_ready') {
                await this.applyHeavyWater(plotId, refreshedState);
                return true;
            }
            emitToast('info', 'Đang đồng bộ quả chín, thử lại sau một lát.');
            return false;
        }

        await this.harvest(plotId);
        return true;
    }

    async onWorldTap(event) {
        const detail = event.detail || {};
        if (this.pendingPlotId) return;

        const rect = this.surface?.getBoundingClientRect?.();
        const width = Math.max(Number(rect?.width) || window.innerWidth, 1);
        const height = Math.max(Number(rect?.height) || window.innerHeight, 1);
        const localX = Number(detail.clientX || 0) - Number(rect?.left || 0);
        const localY = Number(detail.clientY || 0) - Number(rect?.top || 0);
        if (localX < 0 || localY < 0 || localX > width || localY > height) return;
        this.pointer.x = (localX / width) * 2 - 1;
        this.pointer.y = -(localY / height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hit = this.raycaster.intersectObjects(this.plots, false)[0];
        if (!hit?.object) return;

        const plotMesh = hit.object;
        const plotId = String(plotMesh.userData?.id || '');
        if (!plotId) return;

        plotMesh.getWorldPosition(this.plotWorldPosition);
        const distance = this.player?.position?.distanceTo?.(this.plotWorldPosition) ?? 0;
        if (distance > INTERACTION_DISTANCE) {
            emitToast('info', 'Hãy lại gần ô đất rồi thử lại.');
            return;
        }

        const state = this.stateByPlot.get(plotId) || normalizePlot({ id: plotId });
        const selected = this.hotbar?.getSelectedItem?.();

        if (state.status === 'withered') {
            if (selected?.type === 'tool' && selected.id === 'shovel') {
                await this.clearWitheredPlot(plotId);
            } else {
                emitToast('info', 'Cây đã hết vòng đời. Chọn Sẻng ở ô 0 để dọn đất.');
            }
            return;
        }

        if (selected?.type === 'tool' && selected.id === 'shovel') {
            emitToast('info', 'Sẻng chỉ dùng để dọn cây đã héo.');
            return;
        }

        const activeGear = this.getActiveGear();
        const serverNow = this.getServerNow();
        const readyAt = Number(state.plantedAt || 0) + Number(state.growMs || 0);
        const locallyMature = Boolean(
            state.seedType
            && ['growing', 'fruit_cooldown'].includes(state.status)
            && readyAt > 0
            && serverNow >= readyAt
        );

        // The server owns fruit generation, but the client countdown can reach
        // zero before the next farm-state request. Do not trap the player in an
        // endless "0 giây" toast: harvest directly or refresh once for gear use.
        if (locallyMature) {
            if (activeGear === 'heavy_water_can') {
                await this.refreshFarmSnapshot({ silent: false });
                const refreshedState = this.stateByPlot.get(plotId) || state;
                if (refreshedState.status === 'fruit_ready') {
                    await this.applyHeavyWater(plotId, refreshedState);
                } else {
                    emitToast('info', 'Đang đồng bộ quả chín, chạm lại sau một lát.');
                }
            } else {
                await this.harvest(plotId);
            }
            return;
        }

        if (activeGear && state.status !== 'fruit_ready') {
            emitToast('info', 'Bình Tưới chỉ dùng được trên cây đã có quả chín.');
            return;
        }
        if (state.status === 'fruit_ready') {
            if (activeGear === 'heavy_water_can') {
                await this.applyHeavyWater(plotId, state);
            } else {
                await this.harvest(plotId);
            }
            return;
        }

        if (state.seedType && state.status !== 'empty') {
            const action = state.status === 'fruit_cooldown' ? 'Quả đang mọc lại' : 'Cây đang lớn';
            emitToast('info', `${action}, còn khoảng ${formatRemaining(readyAt - serverNow)}.`);
            return;
        }

        if (!selected || selected.type !== 'seed') {
            emitToast('info', 'Chọn một Seed ở hotbar rồi chạm vào một ô đất riêng.');
            return;
        }

        await this.plant(plotId, selected.seedId);
    }

    async plant(plotId, seedType) {
        this.pendingPlotId = plotId;
        try {
            const result = await apiClient.plantSeed(plotId, seedType);
            this.syncServerTime(result?.serverTime);
            if (result.plot) this.mergePlot(result.plot);
            this.onFarmDataChanged?.(result, { source: 'plant', plotId });
            window.game?.player?.playPlant?.();
            const crop = this.getCropMeta(seedType);
            emitToast('success', `Đã trồng ${crop?.name || seedType}.`);
        } catch (error) {
            const messages = {
                NOT_ENOUGH_SEED: 'Bạn đã hết hạt giống này.',
                NOT_ENOUGH_ENERGY: 'Không đủ năng lượng để trồng.',
                PLOT_NOT_EMPTY: 'Ô đất này đã có cây.',
                PLOT_NOT_FOUND: 'Không tìm thấy ô đất.',
                CROP_PLANT_LIMIT_REACHED: error?.data?.message || 'Đã đạt giới hạn trồng của loại cây này.'
            };
            emitToast('error', messages[error?.code] || error?.message || 'Không thể trồng cây.');
        } finally {
            this.pendingPlotId = '';
        }
    }

    async applyHeavyWater(plotId, state) {
        const fruit = Array.isArray(state.fruits) ? state.fruits.find((item) => item?.status === 'ready' || !item?.status) : null;
        if (!fruit?.id) {
            this.clearActiveGear();
            emitToast('error', 'Cây này chưa có quả chín để tưới.');
            return;
        }

        this.pendingPlotId = plotId;
        try {
            const result = await apiClient.applyHeavyWater(plotId, fruit.id);
            this.syncServerTime(result?.serverTime);
            const nextState = {
                ...state,
                fruits: state.fruits.map((item) => String(item.id) === String(result.updatedFruit?.id) ? result.updatedFruit : item)
            };
            this.stateByPlot.set(plotId, nextState);
            this.onFarmDataChanged?.(result, { source: 'heavy-water', plotId, fruitId: fruit.id });
            emitToast('success', result.message || 'Đã tưới tăng trọng cho quả chín.');
        } catch (error) {
            emitToast('error', error?.message || 'Không thể dùng Bình Tưới.');
        } finally {
            this.pendingPlotId = '';
            this.clearActiveGear();
        }
    }

    async clearWitheredPlot(plotId) {
        this.pendingPlotId = plotId;
        try {
            const result = await apiClient.clearWitheredPlot(plotId);
            this.syncServerTime(result?.serverTime);
            if (result.plot) this.mergePlot(result.plot);
            this.onFarmDataChanged?.(result, { source: 'clear-withered', plotId });
            window.game?.player?.playHarvest?.();
            emitToast('success', 'Đã dọn cây héo và giải phóng ô đất.');
        } catch (error) {
            const message = error?.code === 'PLOT_NOT_WITHERED'
                ? 'Chỉ có thể dọn cây đã hết vòng đời.'
                : (error?.message || 'Không thể dọn ô đất.');
            emitToast('error', message);
        } finally {
            this.pendingPlotId = '';
        }
    }

    async harvest(plotId) {
        this.pendingPlotId = plotId;
        try {
            const result = await apiClient.harvestPlot(plotId);
            this.syncServerTime(result?.serverTime);
            if (result.plot) this.mergePlot(result.plot);
            this.onFarmDataChanged?.(result, { source: 'harvest', plotId });
            window.game?.player?.playHarvest?.();
            const totalKg = (result.fruits || []).reduce((sum, fruit) => sum + Number(fruit.weightKg || 0), 0);
            const jackpot = (result.fruits || []).some((fruit) => fruit.hitAbsoluteMax);
            emitToast('success', `Đã hái ${result.fruits?.length || 0} quả · ${totalKg.toFixed(2)} kg vào kho${jackpot ? ' · MAX KG!' : ''}. Mang tới NPC Sell để bán.`);
        } catch (error) {
            this.syncServerTime(error?.data?.serverTime);
            if (error?.code === 'PLANT_NOT_READY') {
                const readyAt = Number(error?.data?.readyAt || 0);
                const remaining = readyAt > 0 ? readyAt - this.getServerNow() : 1000;
                emitToast('info', `Cây chưa chín, còn khoảng ${formatRemaining(Math.max(remaining, 1000))}.`);
                void this.refreshFarmSnapshot({ silent: true });
            } else {
                emitToast('error', error?.message || 'Chưa thể thu hoạch cây này.');
            }
        } finally {
            this.pendingPlotId = '';
        }
    }

    dispose() {
        this.disposed = true;
        window.removeEventListener('bloom-world-tap', this.boundWorldTap);
        for (const group of this.visualByPlot.values()) this._unregisterCropWind(group);
        this.modelBuilder?.dispose();
        this.stateByPlot.clear();
        this.visualByPlot.clear();
        this.plotById.clear();
    }
}
