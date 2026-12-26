import * as THREE from 'three';

export class InputManager {
    constructor() {
        this.keys = Object.create(null);
        this.joystickVector = new THREE.Vector2();
        this.outputVector = new THREE.Vector2();
        this.isJoystickActive = false;
        this.jumpQueued = false;
        this.runButtonActive = false;
        this.boundKeyDown = (event) => this.onKey(event, true);
        this.boundKeyUp = (event) => this.onKey(event, false);
        this.boundBlur = () => this.reset();
        this.boundVisibility = () => { if (document.hidden) this.reset(); };
        window.addEventListener('keydown', this.boundKeyDown, { passive: false });
        window.addEventListener('keyup', this.boundKeyUp, { passive: false });
        window.addEventListener('blur', this.boundBlur);
        document.addEventListener('visibilitychange', this.boundVisibility);
    }

    normalizeKey(event) {
        if (event.code === 'Space' || event.key === ' ') return 'space';
        return String(event.key || '').toLowerCase();
    }

    onKey(event, pressed) {
        const tag = event.target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

        const key = this.normalizeKey(event);
        if (!key) return;

        if (key === 'space') {
            event.preventDefault();
            if (pressed && !this.keys.space && !event.repeat) this.requestJump();
        }
        this.keys[key] = pressed;
    }

    setJoystick(x, y, active) {
        this.joystickVector.set(Number(x) || 0, Number(y) || 0);
        if (this.joystickVector.lengthSq() > 1) this.joystickVector.normalize();
        this.isJoystickActive = Boolean(active);
    }

    requestJump() {
        this.jumpQueued = true;
    }

    setRunButton(active) {
        this.runButtonActive = Boolean(active);
    }

    reset() {
        this.keys = Object.create(null);
        this.joystickVector.set(0, 0);
        this.outputVector.set(0, 0);
        this.isJoystickActive = false;
        this.jumpQueued = false;
        this.runButtonActive = false;
    }

    consumeJump() {
        const queued = this.jumpQueued;
        this.jumpQueued = false;
        return queued;
    }

    getInputVector() {
        const vector = this.outputVector.set(0, 0);
        if (this.isJoystickActive) return vector.copy(this.joystickVector);
        if (this.keys.w || this.keys.arrowup) vector.y += 1;
        if (this.keys.s || this.keys.arrowdown) vector.y -= 1;
        if (this.keys.a || this.keys.arrowleft) vector.x -= 1;
        if (this.keys.d || this.keys.arrowright) vector.x += 1;
        if (vector.lengthSq() > 1) vector.normalize();
        return vector;
    }

    isRunning() {
        const fullJoystick = this.isJoystickActive && this.joystickVector.lengthSq() >= 0.72;
        return Boolean(this.keys.shift || this.runButtonActive || fullJoystick);
    }

    dispose() {
        window.removeEventListener('keydown', this.boundKeyDown);
        window.removeEventListener('keyup', this.boundKeyUp);
        window.removeEventListener('blur', this.boundBlur);
        document.removeEventListener('visibilitychange', this.boundVisibility);
        this.reset();
    }
}
