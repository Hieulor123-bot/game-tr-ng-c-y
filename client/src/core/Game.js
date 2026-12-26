import {CropFeedback} from '../vegetation/CropFeedback.js';
import {Sprout} from '../player/Sprout.js';
import {MayGarden} from '../world/MayGarden.js';
import {FarCrops} from '../systems/FarCrops.js';
import { Seasons } from '../environment/Seasons.js';
import * as THREE from 'three';
import { Renderer } from './Renderer.js';
import { SceneManager } from './SceneManager.js';
import { OrbitCamera } from '../camera/OrbitCamera.js';
import { CameraBounds } from '../camera/CameraBounds.js';
import { LightingSystem } from '../environment/LightingSystem.js';
import { SkySystem } from '../environment/SkySystem.js';
import { FogSystem } from '../environment/FogSystem.js';
import { EnvironmentAnimator } from '../environment/EnvironmentAnimator.js';
import { WorldTimeSystem } from '../environment/WorldTimeSystem.js';
import { AmbientLifeSystem } from '../environment/AmbientLifeSystem.js';
import { Player } from '../player/Player.js';
import { PlayerMovement } from '../player/PlayerMovement.js';
import { InputManager } from '../input/InputManager.js';
import { MobileJoystick } from '../input/MobileJoystick.js';
import { ResourceCache } from './ResourceCache.js';
import { GameLoop } from './GameLoop.js';
import { FarmWorld } from '../world/FarmWorld.js';
import { UIManager } from '../ui/UIManager.js';
import { HUD } from '../ui/HUD.js';
import { Hotbar } from '../ui/Hotbar.js';
import { PanelManager } from '../ui/PanelManager.js';
import { LoadingScreen } from '../ui/LoadingScreen.js';
import { RotateOverlay } from '../ui/RotateOverlay.js';
import { ToastManager } from '../ui/ToastManager.js';
import { DebugPerf } from './DebugPerf.js';
import { apiClient } from '../services/ApiClient.js';
import { AuthBootstrap } from '../services/AuthBootstrap.js';
import { getDeviceProfile } from './DeviceProfile.js';
import { MobileDisplayMode } from './MobileDisplayMode.js';
import { mapConfig } from '../data/mapConfig.js';
import { SeedPacketFactory } from '../items/SeedPacketFactory.js';
import { InteractionSystem } from '../systems/InteractionSystem.js';
import { PlantingSystem } from '../systems/PlantingSystem.js';

const ENV_EFFECTS_STORAGE_KEY = 'bloom.environmentEffects';

function readEnvironmentEffects() {
    try {
        return window.localStorage?.getItem(ENV_EFFECTS_STORAGE_KEY) !== 'off';
    } catch {
        return true;
    }
}

function storeEnvironmentEffects(enabled) {
    try {
        window.localStorage?.setItem(ENV_EFFECTS_STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
        // Storage may be blocked in some in-app browsers.
    }
}

export class Game {
    constructor(canvasId) {
        this.canvas = document.getElementById(canvasId);
        if (!this.canvas) throw new Error('GAME_CANVAS_NOT_FOUND');
        this.loadingScreen = new LoadingScreen();
        this.mobileDisplayMode = new MobileDisplayMode();
        this.rotateOverlay = new RotateOverlay();
        this.toastManager = new ToastManager();
        this.resourceCache = new ResourceCache();
        this.activeGear = null;
        this.panelOpen = false;
        this.boundReconnect=async()=>{
            if(!this.gameLoop?.running)return;
            try{
              const {gameData,farmData}=await this.loadProtectedData();
              if(!this.gameLoop?.running)return;
              this.applyServerData(gameData);this.applyFarmData(farmData);this.seasons.apply(gameData.user?.orchard);
              window.dispatchEvent(new CustomEvent('bloom-toast',{detail:{type:'success',message:'Đã đồng bộ lại nông trại'}}));
            }catch{window.dispatchEvent(new CustomEvent('bloom-toast',{detail:{type:'error',message:'Chưa đồng bộ được. Mở lại sổ để kiểm tra.'}}))}
        };
        window.addEventListener('online',this.boundReconnect);
        this.boundResize = () => this.onResize();
        this.boundAuthRequired = () => this.onAuthRequired();
        this.boundHotbarChange = (event) => this.onHotbarChange(event);
        window.addEventListener('resize', this.boundResize);
        window.addEventListener('bloom-auth-required', this.boundAuthRequired);
        this.takePhoto = e => {
            if (e.code !== 'KeyP' || e.ctrlKey || e.altKey || e.metaKey || e.repeat || this.panelOpen || !this.gameLoop?.running || e.target?.matches?.('input,textarea,[contenteditable]')) return;
            this.render();
            this.canvas.toBlob(blob=>{
                if(!blob)return;
                const a=document.createElement('a');
                a.download='BloomGarden-'+Date.now()+'.png';
                a.href=URL.createObjectURL(blob);
                a.click();
                setTimeout(()=>URL.revokeObjectURL(a.href),5000);
            },'image/png');
        };
        window.addEventListener('keydown',this.takePhoto);
        this.ready = this.init();
    }

    async init() {
        try {
            this.loadingScreen.update('Đang xác thực...', 8);
            await AuthBootstrap.ensureAuthenticated();

            this.loadingScreen.update('Khởi tạo đồ họa...', 18);
            this.renderer = new Renderer(this.canvas);
            this.sceneManager = new SceneManager();
            const { mobile } = getDeviceProfile();
            this.cameraBounds = new CameraBounds({ mobile });
            this.camera = new OrbitCamera(this.cameraBounds);
            this.lighting = new LightingSystem(this.sceneManager.instance, this.renderer.quality);
            this.sky = new SkySystem(this.sceneManager.instance, this.resourceCache, this.renderer.quality);
            this.fog = new FogSystem(this.sceneManager.instance);
            this.worldTime = new WorldTimeSystem();
            this.ambientLife = new AmbientLifeSystem(this.sceneManager.instance, this.renderer.quality);
            this.environmentAnimator = new EnvironmentAnimator(this.renderer.quality);
            this.lastWorldTimeSecond = -1;
            this.applyWorldTime(this.worldTime.update());
            this.environmentEffects = readEnvironmentEffects();
            this.environmentUpdateElapsed = 0;
            this.interactionUpdateElapsed = 0;
            this.input = new InputManager();
            this.mobileJoystick = new MobileJoystick(this.input);

            if (new URLSearchParams(window.location.search).get('debugPerf') === '1') {
                this.debugPerf = new DebugPerf(this.renderer);
            }

            this.loadingScreen.update('Tải dữ liệu nông trại...', 32);
            const { gameData, farmData } = await this.loadProtectedData();
            this.gameData = gameData;
            this.farmData = farmData;
            this.setCropCatalog(gameData.plants || []);

            this.loadingScreen.update('Xây dựng thế giới...', 50);
            this.world = new FarmWorld(this.sceneManager.instance, this.resourceCache, this.environmentAnimator, this.renderer.quality);
            this.setEnvironmentEffects(this.environmentEffects, { persist: false });

            if(new URLSearchParams(window.location.search).get("garden")!=="off")this.may=new MayGarden(this.sceneManager.instance,this.world,this.renderer.instance);
            this.farCrops=new FarCrops(this.sceneManager.instance);
            this.seasons=new Seasons(this.sceneManager.instance,this.world,this.resourceCache);
            this.seasons.apply(gameData.user?.orchard);
            this.loadingScreen.update('Tạo nhân vật...', 68);
            this.player = new Player();
            if(this.may)this.sprout=new Sprout(this.player,this.may.assets);
            this.player.instance.position.set(mapConfig.spawn.x, 0, mapConfig.spawn.z);
            this.sceneManager.add(this.player.instance);
            this.playerMovement = new PlayerMovement(this.player.instance, this.camera.instance, {
                colliders: this.world.colliders,
                worldBounds: this.world.worldBounds
            });
            this.camera.focus(this.player.instance.position);
            // Enter directly at the central garden path and face the crop field.
            // This prevents the first mobile frame from looking into the empty map edge.
            this.camera.resetView?.(this.may ? {snap:true, distance:16, pitch:.34} : {snap:true});

            this.loadingScreen.update('Khởi tạo giao diện...', 82);
            this.hud = new HUD();
            this.hotbar = new Hotbar();
            window.addEventListener('bloom-hotbar-change', this.boundHotbarChange);
            this.plantingSystem = new PlantingSystem({
                camera: this.camera.instance,
                plots: this.world.plots,
                player: this.player.instance,
                hotbar: this.hotbar,
                cache: this.resourceCache,
                cropAnimator: this.environmentAnimator,
                getCropMeta: (id) => this.getCropMeta(id),
                onFarmDataChanged: (data, meta) => this.applyFarmAction(data, meta),
                onFarmSnapshot: (data) => this.applyFarmData(data),
                getActiveGear: () => this.activeGear,
                clearActiveGear: () => this.setActiveGear(null)
            });
            this.panelManager = new PanelManager({
                onDataChanged: (data, meta) => this.applyServerData(data, meta),
                getCropMeta: (id) => this.getCropMeta(id),
                onQualityChanged: (mode) => this.setGraphicsQuality(mode),
                onEnvironmentEffectsChanged: (enabled) => this.setEnvironmentEffects(enabled),
                getSettingsState: () => this.getSettingsState(),
                onGearSelected: (gearId) => this.setActiveGear(gearId),
                getActiveGear: () => this.activeGear,
                onPanelStateChanged: (open) => {
                    this.panelOpen = Boolean(open);
                    if(open&&this.feedback)this.feedback.label.hidden=true;
                    document.documentElement.classList.toggle('panel-open', this.panelOpen);
                    this.resetTransientControls();
                }
            });
            this.uiManager = new UIManager(this.panelManager);
            this.interactionSystem = new InteractionSystem({
                player: this.player.instance,
                camera: this.camera,
                interactables: this.world.interactables,
                getContextAction: () => this.plantingSystem?.getContextAction?.(),
                onInteract: (item) => this.handleWorldInteraction(item)
            });
            this.applyServerData(gameData);
            this.applyFarmData(farmData);

            this.loadingScreen.update('Sẵn sàng!', 100);
            this.feedback=new CropFeedback(this);
            this.gameLoop = new GameLoop(this);
            this.gameLoop.start();
            this.startupMs=performance.now();
            window.setTimeout(() => this.loadingScreen.hide(), 350);
            console.info('Bloom Garden V8.3 client ready.');
        } catch (error) {
            console.error('GAME_INIT_FAILED:', error);
            this.loadingScreen.showError?.(error.message || 'Không thể khởi tạo game.', () => location.reload());
            throw error;
        }
    }

    async loadProtectedData() {
        const requestData = async () => {
            const [gameData, farmData] = await Promise.all([
                apiClient.getMe(),
                apiClient.getFarmState()
            ]);
            return { gameData, farmData };
        };

        try {
            return await requestData();
        } catch (error) {
            if (error?.status !== 401) throw error;
            apiClient.setToken('');
            await AuthBootstrap.ensureAuthenticated();
            return requestData();
        }
    }

    setCropCatalog(plants = []) {
        this.cropCatalog = Array.isArray(plants) ? plants : [];
        this.cropById = new Map(this.cropCatalog.map((crop) => [String(crop.id), crop]));
    }

    getCropMeta(cropId) {
        const id = String(cropId || '');
        return this.cropById?.get(id) || { id, name: id || 'Hạt giống' };
    }

    getInventoryFromData(data = {}) {
        return data.inventory || data.user?.inventory || null;
    }

    syncHotbar(inventory) {
        const seeds = inventory?.seeds || {};
        this.hotbar?.setSeedInventory(seeds, this.cropCatalog || []);
    }

    applyFarmData(data = {}) {
        this.plantingSystem?.syncServerTime?.(data.serverTime);
        this.worldTime?.syncServerTime?.(data.serverTime);
        this.farmData = { ...(this.farmData || {}), ...data };
        const inventory = this.getInventoryFromData(data);
        if (inventory) this.syncHotbar(inventory);
        if (Array.isArray(data.garden)) this.plantingSystem?.syncGarden(data.garden);
        this.applyServerData({ xp: data.xp, energy: data.energy });
    }

    applyFarmAction(data = {}, meta = {}) {
        this.feedback?.burst(meta.plotId,meta.source);
        if(data.plot)this.seasons?.celebrate(data.plot.status==='growing'?'plant':'reap');
        this.plantingSystem?.syncServerTime?.(data.serverTime);
        this.worldTime?.syncServerTime?.(data.serverTime);
        const nextFarmData = { ...(this.farmData || {}) };
        if (data.inventory) nextFarmData.inventory = data.inventory;
        if (data.plantLimits) nextFarmData.plantLimits = data.plantLimits;
        if (data.plot?.id) {
            const garden = Array.isArray(nextFarmData.garden) ? [...nextFarmData.garden] : [];
            const index = garden.findIndex((plot) => String(plot?.id || '') === String(data.plot.id));
            if (index >= 0) garden[index] = data.plot;
            else garden.push(data.plot);
            nextFarmData.garden = garden;
            this.plantingSystem?.mergePlot(data.plot);
        } else if (data.updatedFruit?.id && meta?.plotId) {
            const garden = Array.isArray(nextFarmData.garden) ? [...nextFarmData.garden] : [];
            const index = garden.findIndex((plot) => String(plot?.id || '') === String(meta.plotId));
            if (index >= 0) {
                const currentPlot = garden[index] || {};
                garden[index] = {
                    ...currentPlot,
                    fruits: (currentPlot.fruits || []).map((fruit) =>
                        String(fruit?.id || '') === String(data.updatedFruit.id) ? data.updatedFruit : fruit
                    )
                };
                nextFarmData.garden = garden;
            }
        }
        this.farmData = nextFarmData;
        this.applyServerData(data, meta);
    }

    onHotbarChange(event) {
        const item = event.detail?.item || null;
        if (this.heldItem) SeedPacketFactory.disposeHeldItem(this.heldItem);
        this.heldItem = null;

        if (item?.type === 'seed') {
            this.heldItem = SeedPacketFactory.create(item.crop || this.getCropMeta(item.seedId), this.resourceCache);
        } else if (item?.type === 'tool' && item.id === 'shovel') {
            this.heldItem = SeedPacketFactory.createShovel(this.resourceCache);
        }
        this.player?.setHeldItem(this.heldItem);
    }

    handleWorldInteraction(item) {
        if (item?.type === 'crop-harvest') {
            void this.plantingSystem?.activateContextAction?.(item);
        } else if (item?.type === 'sell') {
            this.panelManager?.openPanel('sell');
        } else if (item?.type === 'fishing') {
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: {
                    type: 'info',
                    message: item.placeholder || 'Tính năng câu cá đang được phát triển'
                }
            }));
        }
    }

    interactCurrent() {
        return this.interactionSystem?.interact?.();
    }

    teleportPlayerTo(pointName = 'garden') {
        const target = mapConfig.quickTravel?.[pointName];
        if (!target || !this.player?.instance) return false;

        this.player.instance.position.set(target.x, 0, target.z);
        this.playerMovement?.velocity?.set?.(0, 0, 0);
        if (this.playerMovement) {
            this.playerMovement.verticalVelocity = 0;
            this.playerMovement.grounded = true;
        }
        this.camera?.focus?.(this.player.instance.position);
        this.camera?.resetView?.({ snap: true });

        const labels = {
            garden: 'Đã quay về khu vườn chính.',
            spawn: 'Đã quay về cổng nông trại.'
        };
        window.dispatchEvent(new CustomEvent('bloom-toast', {
            detail: { type: 'info', message: labels[pointName] || 'Đã dịch chuyển.' }
        }));
        return true;
    }


    setActiveGear(gearId) {
        const requested = gearId ? String(gearId) : null;
        this.activeGear = requested && this.activeGear === requested ? null : requested;
        document.documentElement.classList.toggle('gear-use-mode', Boolean(this.activeGear));
        return this.activeGear;
    }

    resetTransientControls() {
        this.input?.reset?.();
        this.mobileJoystick?.resetControls?.();
        this.camera?.cancelInteraction?.();
    }

    setGraphicsQuality(mode) {
        const quality = this.renderer?.setQualityMode?.(mode);
        if (quality) {
            this.lighting?.applyQuality?.(quality);
            if(this.gameLoop){this.gameLoop.resetStats();this.gameLoop.panelFrameRendered=false}
            this.environmentAnimator?.setQuality?.(quality);
        }
        return quality;
    }

    applyWorldTime(state) {
        if (!state) return;
        this.worldTimeState = state;
        this.sky?.setTimeState?.(state);
        this.lighting?.setTimeState?.(state);
        this.fog?.setTimeState?.(state);
        this.ambientLife?.setTimeState?.(state);
        this.hud?.updateWorldTime?.(state);
        document.documentElement.dataset.worldPeriod = state.bloodMoon
            ? 'blood-moon'
            : (state.isNight ? 'night' : 'day');
    }

    setEnvironmentEffects(enabled, { persist = true } = {}) {
        this.environmentEffects = Boolean(enabled);
        this.environmentAnimator?.setEnabled?.(this.environmentEffects);
        this.lighting?.setEnabled?.(this.environmentEffects);
        if (persist) storeEnvironmentEffects(this.environmentEffects);
        return this.environmentEffects;
    }

    getSettingsState() {
        return {
            qualityMode: this.renderer?.qualityMode || 'auto',
            environmentEffects: this.environmentEffects !== false
        };
    }

    applyServerData(data = {}, meta = {}) {
        this.gameData = { ...this.gameData, ...Object.fromEntries(Object.entries(data).filter(([,v])=>v!=null)) };
        const user = this.gameData.user || {};
        const wallet = this.gameData.wallet = {...(this.gameData.wallet || {}), ...data.user, ...data.wallet};
        for (const key of ['earnedCoins','paidGems','rewardVND']) if (data[key]!=null) wallet[key]=data[key];
        const xp = data.xp || this.gameData?.xp || {};
        const energy = data.energy || this.gameData?.energy || {};
        if (Array.isArray(data.plants)) this.setCropCatalog(data.plants);
        const inventory = this.getInventoryFromData(data);
        if (inventory) {
            this.syncHotbar(inventory);
            this.farmData = { ...(this.farmData || {}), inventory };
        }

        if (data.plantLimits) {
            this.farmData = { ...(this.farmData || {}), plantLimits: data.plantLimits };
        }

        this.hud?.update({
            level: xp.level ?? user.level ?? 0,
            xp: xp.xp ?? user.xp ?? 0,
            maxXp: xp.xpNeed ?? 100,
            coins: data.earnedCoins ?? wallet.earnedCoins ?? user.earnedCoins ?? 0,
            energy: energy.energy ?? data.energy?.energy ?? user.energy ?? 0,
            maxEnergy: energy.maxEnergy ?? data.energy?.maxEnergy ?? 150,
            gems: data.paidGems ?? wallet.paidGems ?? user.paidGems ?? 0,
            vnd: data.rewardVND ?? wallet.rewardVND ?? user.rewardVND ?? 0
        });
    }

    onAuthRequired() {
        apiClient.setToken('');
        window.BloomAuth?.showLogin?.();
    }

    onResize() {
        this.renderer?.resize();
        if(this.gameLoop){this.gameLoop.resetStats();this.gameLoop.panelFrameRendered=false;}
        this.camera?.resize();
    }

    update(deltaTime) {
        const inputVector = this.input.getInputVector();
        const jumpRequested = this.input.consumeJump();
        this.playerMovement.update(inputVector, this.input.isRunning(), jumpRequested, deltaTime);
        this.player.animator.update(deltaTime, this.playerMovement.velocity, this.playerMovement.grounded);
        this.camera.update(this.player.instance.position, deltaTime);
        this.world?.update?.(deltaTime, this.player.instance.position);
        this.seasons.update(deltaTime,this.player.instance.position,Date.now()+this.worldTime.serverOffsetMs,this.environmentEffects,this.renderer.quality);

        if (this.environmentEffects) {
            this.environmentUpdateElapsed += deltaTime;
            const qualityMode = this.renderer?.qualityMode || 'auto';
            const environmentInterval = qualityMode === 'low'
                ? 1 / 15
                : (this.renderer?.quality?.lowPower ? 1 / 20 : 1 / 30);
            if (this.environmentUpdateElapsed >= environmentInterval) {
                const elapsed = Math.min(this.environmentUpdateElapsed, 0.1);
                const timeState = this.worldTime?.update?.(Date.now());
                const worldSecond = Math.floor(Number(timeState?.cycleTime || 0));
                if (worldSecond !== this.lastWorldTimeSecond) {
                    this.lastWorldTimeSecond = worldSecond;
                    this.applyWorldTime(timeState);
                }
                this.environmentAnimator.update(elapsed);
                this.ambientLife?.update?.(elapsed);
                this.lighting?.update?.(elapsed);
                this.environmentUpdateElapsed %= environmentInterval;
            }
        } else {
            this.environmentUpdateElapsed = 0;
        }

        this.plantingSystem?.update();
        this.feedback?.update(deltaTime);

        this.interactionSystem?.updatePromptPosition?.();
        this.interactionUpdateElapsed += deltaTime;
        if (this.interactionUpdateElapsed >= 0.1) {
            this.interactionSystem?.update();
            this.interactionUpdateElapsed %= 0.1;
        }

        const adaptiveQuality = this.renderer.trackFrame(this.gameLoop?.realDelta || deltaTime);
        if (adaptiveQuality) {this.gameLoop?.resetStats();this.lighting?.applyQuality?.(adaptiveQuality);}

    }

    render() {
        this.plantingSystem.vegetationWind=this.world.meadow.wind;
        this.world.meadow.update(this.camera.instance,this.renderer.quality,this.seasons.time,this.seasons.weather,this.environmentEffects!==false);
        this.sprout?.update(this.camera.instance);
        this.may?.update(this.camera.instance,this.environmentAnimator.time,this.worldTimeState?.daylight,this.renderer.quality);
        this.farCrops.update(this.plantingSystem,this.camera.instance,this.renderer.quality,this.worldTimeState?.daylight);
        this.renderer.render(this.sceneManager.instance, this.camera.instance);
    }

    dispose() {
        window.removeEventListener('online',this.boundReconnect);
        this.gameLoop?.dispose();
        window.removeEventListener('keydown',this.takePhoto);
        this.sprout?.dispose();
        this.may?.dispose();
        this.feedback?.dispose();
        this.world?.meadow?.dispose();
        this.farCrops?.dispose();this.seasons?.dispose();
        this.mobileJoystick?.dispose();
        this.input?.dispose();
        this.camera?.dispose();
        this.uiManager?.dispose();
        this.interactionSystem?.dispose();
        this.plantingSystem?.dispose();
        this.panelManager?.dispose();
        this.hotbar?.dispose();
        window.removeEventListener('bloom-hotbar-change', this.boundHotbarChange);
        if (this.heldItem) SeedPacketFactory.disposeHeldItem(this.heldItem);
        this.rotateOverlay?.dispose();
        this.mobileDisplayMode?.dispose();
        this.toastManager?.dispose();
        this.ambientLife?.dispose?.();
        this.sky?.dispose();
        this.lighting?.dispose?.();
        this.panelOpen = false;
        document.documentElement.classList.remove('gear-use-mode', 'panel-open');
        this.resourceCache.clear();
        this.sceneManager?.instance?.traverse(obj=>{if(obj.isInstancedMesh)obj.dispose()});
        this.debugPerf?.panel?.remove();
        this.renderer?.dispose();
        window.removeEventListener('resize', this.boundResize);
        window.removeEventListener('bloom-auth-required', this.boundAuthRequired);
    }
}
