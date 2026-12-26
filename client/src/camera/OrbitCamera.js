import * as THREE from 'three';
import { VISUAL_CONFIG } from '../data/visualConfig.js';

/**
 * Allocation-free third-person orbit camera.
 *
 * Desktop: drag empty world space with left/right mouse, wheel to zoom.
 * Touch: one-finger orbit, two-finger orbit + pinch zoom.
 * A short primary tap is forwarded to the planting system.
 */
const MOUSE_YAW_SENSITIVITY = 0.0048;
const MOUSE_PITCH_SENSITIVITY = 0.0042;
const TOUCH_YAW_SENSITIVITY = 0.0068;
const TOUCH_PITCH_SENSITIVITY = 0.0064;
const WHEEL_ZOOM_SENSITIVITY = 0.045;
const PINCH_ZOOM_SENSITIVITY = 0.075;
const DRAG_THRESHOLD_PX = 8;
const TAP_MAX_MS = 420;

// Elevation is measured from the horizontal plane. Keep only a small safety
// margin from the ground/vertical singularity; the player can otherwise orbit
// freely from a low Roblox-like view to a high overview.
const DESKTOP_MIN_ELEVATION = 0.015;
const DESKTOP_MAX_ELEVATION = Math.PI / 2 - 0.015;
const MOBILE_MIN_ELEVATION = 0.015;
const MOBILE_MAX_ELEVATION = Math.PI / 2 - 0.015;
const DESKTOP_DEFAULT_ELEVATION = 0.48;
const MOBILE_DEFAULT_ELEVATION = 0.58;
const TARGET_HEIGHT = 1.72;
const GROUND_BUFFER = 1.4;
const TWO_PI = Math.PI * 2;


function isMousePointer(event) {
    return event.pointerType === 'mouse';
}

export class OrbitCamera {
    constructor(bounds) {
        if (!bounds) throw new Error('ORBIT_CAMERA_BOUNDS_REQUIRED');

        this.bounds = bounds;
        this.instance = new THREE.PerspectiveCamera(
            VISUAL_CONFIG.CAMERA.FOV,
            window.innerWidth / Math.max(window.innerHeight, 1),
            VISUAL_CONFIG.CAMERA.NEAR,
            VISUAL_CONFIG.CAMERA.FAR
        );

        this._clampedTarget = new THREE.Vector3();
        this._dampTarget = new THREE.Vector3();
        this._offset = new THREE.Vector3();
        this._camPos = new THREE.Vector3();

        this.minElevation = bounds.mobile ? MOBILE_MIN_ELEVATION : DESKTOP_MIN_ELEVATION;
        this.maxElevation = bounds.mobile ? MOBILE_MAX_ELEVATION : DESKTOP_MAX_ELEVATION;
        this.distance = this.bounds.clampZoom(bounds.mobile ? 22 : VISUAL_CONFIG.CAMERA.DISTANCE);
        this.yaw = bounds.mobile ? Math.PI : Math.PI * 0.75;
        this.pitch = bounds.mobile ? MOBILE_DEFAULT_ELEVATION : DESKTOP_DEFAULT_ELEVATION;
        this._targetYaw = this.yaw;
        this._targetPitch = this.pitch;
        this._targetDistance = this.distance;

        this._mouseGesture = null;
        this._touchPointers = new Map();
        this._touchGesture = null;
        this._touchHadMulti = false;
        this._touchPointBuffer = [null, null];

        this._surface = document.getElementById('cameraTouchZone') || document.getElementById('gameCanvas');
        if (!this._surface) throw new Error('ORBIT_CAMERA_SURFACE_NOT_FOUND');

        this._boundPointerDown = (event) => this._onPointerDown(event);
        this._boundPointerMove = (event) => this._onPointerMove(event);
        this._boundPointerUp = (event) => this._onPointerUp(event);
        this._boundWheel = (event) => this._onWheel(event);
        this._boundContextMenu = (event) => event.preventDefault();
        this._boundResize = () => this.resize();
        this._boundBlur = () => this.cancelInteraction();
        this._boundVisibility = () => {
            if (document.hidden) this.cancelInteraction();
        };

        this._surface.addEventListener('pointerdown', this._boundPointerDown, { passive: false });
        this._surface.addEventListener('pointermove', this._boundPointerMove, { passive: false });
        this._surface.addEventListener('pointerup', this._boundPointerUp, { passive: false });
        this._surface.addEventListener('pointercancel', this._boundPointerUp, { passive: false });
        this._surface.addEventListener('lostpointercapture', this._boundPointerUp);
        this._surface.addEventListener('wheel', this._boundWheel, { passive: false });
        this._surface.addEventListener('contextmenu', this._boundContextMenu);
        window.addEventListener('resize', this._boundResize);
        window.addEventListener('blur', this._boundBlur);
        document.addEventListener('visibilitychange', this._boundVisibility);
    }

    _capturePointer(pointerId) {
        try {
            this._surface.setPointerCapture(pointerId);
        } catch {
            // Embedded browsers may reject pointer capture.
        }
    }

    _releasePointer(pointerId) {
        try {
            if (this._surface.hasPointerCapture(pointerId)) this._surface.releasePointerCapture(pointerId);
        } catch {
            // The browser may already have released this pointer.
        }
    }

    _onPointerDown(event) {
        if (isMousePointer(event)) {
            if (event.button !== 0 && event.button !== 2) return;
            event.preventDefault();
            this._mouseGesture = {
                pointerId: event.pointerId,
                button: event.button,
                startX: event.clientX,
                startY: event.clientY,
                startYaw: this._targetYaw,
                startPitch: this._targetPitch,
                startedAt: performance.now(),
                dragged: event.button === 2
            };
            this._capturePointer(event.pointerId);
            this._surface.classList.add('isOrbiting');
            return;
        }

        if (this._touchPointers.size >= 2) return;
        event.preventDefault();
        this._touchPointers.set(event.pointerId, {
            x: event.clientX,
            y: event.clientY,
            startX: event.clientX,
            startY: event.clientY,
            startedAt: performance.now(),
            dragged: false
        });
        if (this._touchPointers.size > 1) this._touchHadMulti = true;
        this._capturePointer(event.pointerId);
        this._surface.classList.add('isOrbiting');
        this._resetTouchGesture();
    }

    _onPointerMove(event) {
        if (isMousePointer(event)) {
            const gesture = this._mouseGesture;
            if (!gesture || event.pointerId !== gesture.pointerId) return;
            event.preventDefault();
            const dx = event.clientX - gesture.startX;
            const dy = event.clientY - gesture.startY;
            if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) gesture.dragged = true;
            if (!gesture.dragged) return;

            this._targetYaw = gesture.startYaw - dx * MOUSE_YAW_SENSITIVITY;
            this._targetPitch = this._clampElevation(gesture.startPitch + dy * MOUSE_PITCH_SENSITIVITY);
            return;
        }

        const point = this._touchPointers.get(event.pointerId);
        if (!point) return;
        event.preventDefault();
        point.x = event.clientX;
        point.y = event.clientY;
        if (Math.hypot(point.x - point.startX, point.y - point.startY) >= DRAG_THRESHOLD_PX) {
            point.dragged = true;
        }
        this._applyTouchGesture();
    }

    _onPointerUp(event) {
        if (isMousePointer(event)) {
            const gesture = this._mouseGesture;
            if (!gesture || event.pointerId !== gesture.pointerId) return;
            event.preventDefault();
            const elapsed = performance.now() - gesture.startedAt;
            const shouldTap = gesture.button === 0 && !gesture.dragged && elapsed <= TAP_MAX_MS;
            this._releasePointer(event.pointerId);
            this._mouseGesture = null;
            this._surface.classList.remove('isOrbiting');
            if (shouldTap) this._emitWorldTap(event.clientX, event.clientY, 'mouse');
            return;
        }

        const point = this._touchPointers.get(event.pointerId);
        if (!point) return;
        event.preventDefault();
        const wasSinglePointer = this._touchPointers.size === 1;
        const elapsed = performance.now() - point.startedAt;
        const shouldTap = wasSinglePointer && !this._touchHadMulti && !point.dragged && elapsed <= TAP_MAX_MS;
        const tapX = Number(event.clientX) || point.x;
        const tapY = Number(event.clientY) || point.y;

        this._touchPointers.delete(event.pointerId);
        this._releasePointer(event.pointerId);
        this._resetTouchGesture();
        if (this._touchPointers.size === 0) {
            this._touchHadMulti = false;
            this._surface.classList.remove('isOrbiting');
        }
        if (shouldTap) this._emitWorldTap(tapX, tapY, event.pointerType || 'touch');
    }

    _emitWorldTap(clientX, clientY, pointerType) {
        window.dispatchEvent(new CustomEvent('bloom-world-tap', {
            detail: {
                clientX: Number(clientX) || 0,
                clientY: Number(clientY) || 0,
                pointerType: String(pointerType || 'touch')
            }
        }));
    }

    _readTouchPoints() {
        let index = 0;
        for (const point of this._touchPointers.values()) {
            this._touchPointBuffer[index] = point;
            index += 1;
            if (index === 2) break;
        }
        while (index < 2) {
            this._touchPointBuffer[index] = null;
            index += 1;
        }
        return this._touchPointers.size;
    }

    _resetTouchGesture() {
        const count = this._readTouchPoints();
        const first = this._touchPointBuffer[0];
        const second = this._touchPointBuffer[1];
        if (!count || !first) {
            this._touchGesture = null;
            return;
        }

        if (count === 1 || !second) {
            this._touchGesture = {
                count: 1,
                startX: first.x,
                startY: first.y,
                startYaw: this._targetYaw,
                startPitch: this._targetPitch,
                startDistance: this._targetDistance
            };
            return;
        }

        const dx = second.x - first.x;
        const dy = second.y - first.y;
        this._touchGesture = {
            count: 2,
            startX: (first.x + second.x) * 0.5,
            startY: (first.y + second.y) * 0.5,
            startSpan: Math.max(Math.hypot(dx, dy), 1),
            startYaw: this._targetYaw,
            startPitch: this._targetPitch,
            startDistance: this._targetDistance
        };
    }

    _applyTouchGesture() {
        const gesture = this._touchGesture;
        const count = this._readTouchPoints();
        const first = this._touchPointBuffer[0];
        const second = this._touchPointBuffer[1];
        if (!gesture || count !== gesture.count || !first) {
            this._resetTouchGesture();
            return;
        }

        if (count === 1 || !second) {
            const dx = first.x - gesture.startX;
            const dy = first.y - gesture.startY;
            this._targetYaw = gesture.startYaw - dx * TOUCH_YAW_SENSITIVITY;
            this._targetPitch = this._clampElevation(gesture.startPitch + dy * TOUCH_PITCH_SENSITIVITY);
            return;
        }

        const centerX = (first.x + second.x) * 0.5;
        const centerY = (first.y + second.y) * 0.5;
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const span = Math.max(Math.hypot(dx, dy), 1);

        this._targetYaw = gesture.startYaw - (centerX - gesture.startX) * TOUCH_YAW_SENSITIVITY;
        this._targetPitch = this._clampElevation(
            gesture.startPitch + (centerY - gesture.startY) * TOUCH_PITCH_SENSITIVITY
        );
        this._targetDistance = this.bounds.clampZoom(
            gesture.startDistance + (gesture.startSpan - span) * PINCH_ZOOM_SENSITIVITY
        );
    }

    _onWheel(event) {
        event.preventDefault();
        this._targetDistance = this.bounds.clampZoom(
            this._targetDistance + event.deltaY * WHEEL_ZOOM_SENSITIVITY
        );
    }

    _clampElevation(value) {
        return THREE.MathUtils.clamp(value, this.minElevation, this.maxElevation);
    }

    resize() {
        this.instance.aspect = window.innerWidth / Math.max(window.innerHeight, 1);
        this.instance.updateProjectionMatrix();
    }

    focus(position) {
        if (!position) return;
        this._clampedTarget.copy(position);
        this._clampedTarget.y = Number(position.y || 0) + TARGET_HEIGHT;
        this.bounds.clampPosition(this._clampedTarget);
        this._dampTarget.copy(this._clampedTarget);
    }

    resetView({
        yaw = Math.PI,
        pitch = this.bounds.mobile ? 0.58 : 0.52,
        distance = this.bounds.mobile ? 24 : 27,
        snap = true
    } = {}) {
        this._targetYaw = Number.isFinite(Number(yaw)) ? Number(yaw) : Math.PI;
        this._targetPitch = this._clampElevation(Number(pitch));
        this._targetDistance = this.bounds.clampZoom(Number(distance));
        if (snap) {
            this.yaw = this._targetYaw;
            this.pitch = this._targetPitch;
            this.distance = this._targetDistance;
        }
    }

    getYaw() {
        return this.yaw;
    }

    cancelInteraction() {
        if (this._mouseGesture) this._releasePointer(this._mouseGesture.pointerId);
        this._mouseGesture = null;
        for (const pointerId of this._touchPointers.keys()) this._releasePointer(pointerId);
        this._touchPointers.clear();
        this._touchGesture = null;
        this._touchHadMulti = false;
        this._surface.classList.remove('isOrbiting');
    }

    update(playerPosition, deltaTime) {
        if (!playerPosition) return;
        const dt = Math.min(Math.max(Number(deltaTime) || 1 / 60, 0.001), 0.05);
        const followFactor = 1 - Math.exp(-9 * dt);
        const orbitFactor = 1 - Math.exp(-11 * dt);

        this._clampedTarget.copy(playerPosition);
        this._clampedTarget.y = Number(playerPosition.y || 0) + TARGET_HEIGHT;
        this.bounds.clampPosition(this._clampedTarget);
        this._dampTarget.lerp(this._clampedTarget, followFactor);

        this.yaw += (this._targetYaw - this.yaw) * orbitFactor;
        this.pitch += (this._targetPitch - this.pitch) * orbitFactor;
        this.distance += (this._targetDistance - this.distance) * orbitFactor;

        if (Math.abs(this.yaw) > TWO_PI * 4 || Math.abs(this._targetYaw) > TWO_PI * 4) {
            const turns = Math.trunc(this._targetYaw / TWO_PI);
            const offset = turns * TWO_PI;
            this.yaw -= offset;
            this._targetYaw -= offset;
        }

        this.pitch = this._clampElevation(this.pitch);
        this._targetPitch = this._clampElevation(this._targetPitch);
        this.distance = this.bounds.clampZoom(this.distance);
        this._targetDistance = this.bounds.clampZoom(this._targetDistance);

        const horizontalDistance = Math.cos(this.pitch) * this.distance;
        this._offset.set(
            Math.sin(this.yaw) * horizontalDistance,
            Math.sin(this.pitch) * this.distance,
            Math.cos(this.yaw) * horizontalDistance
        );
        this._camPos.copy(this._dampTarget).add(this._offset);
        if (this._camPos.y < GROUND_BUFFER) this._camPos.y = GROUND_BUFFER;

        this.instance.position.copy(this._camPos);
        this.instance.lookAt(this._dampTarget);
    }

    dispose() {
        this.cancelInteraction();
        this._surface.removeEventListener('pointerdown', this._boundPointerDown);
        this._surface.removeEventListener('pointermove', this._boundPointerMove);
        this._surface.removeEventListener('pointerup', this._boundPointerUp);
        this._surface.removeEventListener('pointercancel', this._boundPointerUp);
        this._surface.removeEventListener('lostpointercapture', this._boundPointerUp);
        this._surface.removeEventListener('wheel', this._boundWheel);
        this._surface.removeEventListener('contextmenu', this._boundContextMenu);
        window.removeEventListener('resize', this._boundResize);
        window.removeEventListener('blur', this._boundBlur);
        document.removeEventListener('visibilitychange', this._boundVisibility);
    }
}
