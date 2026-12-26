import { getDeviceProfile } from '../core/DeviceProfile.js';

// V19.1.4.3 legacy JOYSTICK_RADIUS = 26. The current invisible touch joystick
// uses a wider travel radius so walking/running direction is easier to control.
const JOYSTICK_RADIUS = 46;
const JOYSTICK_DEAD_ZONE = 0.12;

export class MobileJoystick {
    constructor(inputManager) {
        this.inputManager = inputManager;
        this.zone = document.getElementById('joystickZone');
        this.jumpButton = document.getElementById('jumpBtn');
        this.runButton = document.getElementById('runBtn');
        this.visibilityFrame = 0;
        this.nativePointerId = null;
        this.nativeCenterX = 0;
        this.nativeCenterY = 0;
        this.nativeBase = null;
        this.nativeKnob = null;
        this.boundResize = () => this.scheduleVisibilityUpdate();
        this.boundBlur = () => this.resetControls();
        this.boundVisibility = () => { if (document.hidden) this.resetControls(); };
        this.boundJumpPress = (event) => this.onJumpPress(event);
        this.boundJumpRelease = () => this.jumpButton?.classList.remove('isPressed');
        this.boundRunToggle = (event) => this.onRunToggle(event);
        this.boundJoystickDown = (event) => this.onJoystickDown(event);
        this.boundJoystickMove = (event) => this.onJoystickMove(event);
        this.boundJoystickEnd = (event) => this.onJoystickEnd(event);

        window.addEventListener('resize', this.boundResize);
        window.addEventListener('blur', this.boundBlur);
        document.addEventListener('visibilitychange', this.boundVisibility);
        this.jumpButton?.addEventListener('pointerdown', this.boundJumpPress, { passive: false });
        this.jumpButton?.addEventListener('pointerup', this.boundJumpRelease);
        this.jumpButton?.addEventListener('pointercancel', this.boundJumpRelease);
        this.jumpButton?.addEventListener('pointerleave', this.boundJumpRelease);
        this.runButton?.addEventListener('pointerdown', this.boundRunToggle, { passive: false });
        this.initNativeJoystick();
        this.updateVisibility();
    }

    initNativeJoystick() {
        if (!this.zone || this.nativeBase) return;
        this.nativeBase = document.createElement('div');
        this.nativeBase.className = 'nativeJoystickBase';
        this.nativeBase.setAttribute('aria-hidden', 'true');
        this.nativeKnob = document.createElement('div');
        this.nativeKnob.className = 'nativeJoystickKnob';
        this.nativeBase.appendChild(this.nativeKnob);
        this.zone.appendChild(this.nativeBase);

        this.zone.addEventListener('pointerdown', this.boundJoystickDown, { passive: false });
        this.zone.addEventListener('pointermove', this.boundJoystickMove, { passive: false });
        this.zone.addEventListener('pointerup', this.boundJoystickEnd, { passive: false });
        this.zone.addEventListener('pointercancel', this.boundJoystickEnd, { passive: false });
        this.zone.addEventListener('lostpointercapture', this.boundJoystickEnd);
    }

    onJoystickDown(event) {
        if (this.nativePointerId !== null || event.button > 0) return;
        event.preventDefault();
        event.stopPropagation();
        this.nativePointerId = event.pointerId;
        try{this.zone?.setPointerCapture?.(event.pointerId)}catch{/* WebViews may not grant capture. */}
        const rect = this.zone.getBoundingClientRect();
        this.nativeCenterX = Math.max(JOYSTICK_RADIUS, Math.min(rect.width - JOYSTICK_RADIUS, event.clientX - rect.left));
        this.nativeCenterY = Math.max(JOYSTICK_RADIUS, Math.min(rect.height - JOYSTICK_RADIUS, event.clientY - rect.top));
        this.nativeBase.style.left = `${this.nativeCenterX}px`;
        this.nativeBase.style.top = `${this.nativeCenterY}px`;
        this.nativeBase.classList.add('isActive');
        this.updateNativeVector(event.clientX - rect.left, event.clientY - rect.top);
    }

    onJoystickMove(event) {
        if (event.pointerId !== this.nativePointerId) return;
        event.preventDefault();
        const rect = this.zone.getBoundingClientRect();
        this.updateNativeVector(event.clientX - rect.left, event.clientY - rect.top);
    }

    updateNativeVector(localX, localY) {
        let dx = localX - this.nativeCenterX;
        let dy = localY - this.nativeCenterY;
        const length = Math.hypot(dx, dy);
        if (length > JOYSTICK_RADIUS) {
            const scale = JOYSTICK_RADIUS / length;
            dx *= scale;
            dy *= scale;
        }
        this.nativeKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        const rawX = dx / JOYSTICK_RADIUS;
        const rawY = -dy / JOYSTICK_RADIUS;
        const magnitude = Math.hypot(rawX, rawY);
        if (magnitude <= JOYSTICK_DEAD_ZONE) {
            this.inputManager.setJoystick(0, 0, true);
            return;
        }
        const normalizedMagnitude = Math.min(1, (magnitude - JOYSTICK_DEAD_ZONE) / (1 - JOYSTICK_DEAD_ZONE));
        const scale = normalizedMagnitude / Math.max(magnitude, 0.0001);
        this.inputManager.setJoystick(rawX * scale, rawY * scale, true);
    }

    onJoystickEnd(event) {
        if (this.nativePointerId === null || (event?.pointerId != null && event.pointerId !== this.nativePointerId)) return;
        event?.preventDefault?.();
        this.nativePointerId = null;
        if (this.nativeKnob) this.nativeKnob.style.transform = 'translate(0, 0)';
        this.nativeBase?.classList.remove('isActive');
        this.inputManager.setJoystick(0, 0, false);
    }

    onJumpPress(event) {
        event.preventDefault();
        event.stopPropagation();
        this.jumpButton?.classList.add('isPressed');
        this.inputManager.requestJump();
        window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
    }

    onRunToggle(event) {
        event.preventDefault();
        event.stopPropagation();
        const nextActive = !this.runButton?.classList.contains('isActive');
        this.runButton?.classList.toggle('isActive', nextActive);
        this.runButton?.setAttribute('aria-pressed', String(nextActive));
        this.inputManager.setRunButton(nextActive);
        window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.();
    }

    resetControls() {
        this.onJoystickEnd();
        this.jumpButton?.classList.remove('isPressed');
        this.resetRunButton();
    }

    scheduleVisibilityUpdate() {
        if (this.visibilityFrame) return;
        this.visibilityFrame = window.requestAnimationFrame(() => {
            this.visibilityFrame = 0;
            this.updateVisibility();
        });
    }

    resetRunButton() {
        this.runButton?.classList.remove('isActive');
        this.runButton?.setAttribute('aria-pressed', 'false');
        this.inputManager.setRunButton(false);
    }

    updateVisibility() {
        const profile = getDeviceProfile();
        this.mobileDevice = profile.mobile;
        const controlsAllowed = true;

        document.documentElement.classList.toggle('game-controls', controlsAllowed);
        document.documentElement.classList.toggle('mobile-controls', profile.mobile);
        document.documentElement.classList.toggle('mobile-landscape-controls', profile.mobile && profile.landscape);
        document.documentElement.classList.toggle('mobile-portrait-controls', profile.mobile && profile.portrait);
        document.documentElement.classList.toggle('coarse-pointer', profile.coarsePointer);
        document.documentElement.classList.toggle('desktop-controls', !profile.mobile);
        if (!controlsAllowed) this.resetControls();
    }

    dispose() {
        window.removeEventListener('resize', this.boundResize);
        window.removeEventListener('blur', this.boundBlur);
        document.removeEventListener('visibilitychange', this.boundVisibility);
        if (this.visibilityFrame) window.cancelAnimationFrame(this.visibilityFrame);
        this.jumpButton?.removeEventListener('pointerdown', this.boundJumpPress);
        this.jumpButton?.removeEventListener('pointerup', this.boundJumpRelease);
        this.jumpButton?.removeEventListener('pointercancel', this.boundJumpRelease);
        this.jumpButton?.removeEventListener('pointerleave', this.boundJumpRelease);
        this.runButton?.removeEventListener('pointerdown', this.boundRunToggle);
        this.zone?.removeEventListener('pointerdown', this.boundJoystickDown);
        this.zone?.removeEventListener('pointermove', this.boundJoystickMove);
        this.zone?.removeEventListener('pointerup', this.boundJoystickEnd);
        this.zone?.removeEventListener('pointercancel', this.boundJoystickEnd);
        this.zone?.removeEventListener('lostpointercapture', this.boundJoystickEnd);
        this.resetControls();
        this.nativeBase?.remove();
        this.nativeBase = null;
        this.nativeKnob = null;
        document.documentElement.classList.remove(
            'game-controls',
            'mobile-controls',
            'mobile-landscape-controls',
            'mobile-portrait-controls',
            'coarse-pointer',
            'desktop-controls'
        );
    }
}
