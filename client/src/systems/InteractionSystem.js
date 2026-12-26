import * as THREE from 'three';

const TARGET_REFRESH_MS = 90;
const PROMPT_EDGE_X = 54;
const PROMPT_TOP = 62;
const PROMPT_BOTTOM = 92;

export class InteractionSystem {
    constructor({ player, camera, interactables = [], getContextAction, onInteract }) {
        this.player = player;
        this.camera = camera;
        this.interactables = Array.isArray(interactables) ? interactables : [];
        this.getContextAction = typeof getContextAction === 'function' ? getContextAction : (() => null);
        this.onInteract = onInteract;
        this.current = null;
        this.hint = document.getElementById('hintText');
        this.button = document.getElementById('interactBtn');
        this.keyNode = this.button?.querySelector?.('.contextKey') || null;
        this.verbNode = this.button?.querySelector?.('.contextVerb') || null;
        this.defaultHint = 'WASD  Di chuyển     ·     Kéo để xoay     ·     Space  Nhảy     ·     E  Tương tác';
        this.projectPoint = new THREE.Vector3();
        this.lastTargetRefreshAt = -Infinity;
        this.boundKeyDown = (event) => this.handleKeyDown(event);
        window.addEventListener('keydown', this.boundKeyDown);
        this.updateUI();
    }

    handleKeyDown(event) {
        const tag = event.target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        if (event.key.toLowerCase() === 'e' && !event.repeat) {
            event.preventDefault();
            this.interact();
        }
    }

    findNearest() {
        const position = this.player?.position;
        if (!position) return null;
        let nearest = null;
        let nearestDistanceSq = Infinity;

        for (const item of this.interactables) {
            const dx = position.x - Number(item.x || 0);
            const dz = position.z - Number(item.z || 0);
            const distanceSq = dx * dx + dz * dz;
            const radius = Number(item.radius || 5);
            if (distanceSq <= radius * radius && distanceSq < nearestDistanceSq) {
                nearest = { ...item, distanceSq };
                nearestDistanceSq = distanceSq;
            }
        }

        const contextual = this.getContextAction();
        if (contextual) {
            const distanceSq = Number.isFinite(Number(contextual.distanceSq))
                ? Number(contextual.distanceSq)
                : ((position.x - Number(contextual.x || 0)) ** 2 + (position.z - Number(contextual.z || 0)) ** 2);
            const radius = Number(contextual.radius || 7.5);
            if (distanceSq <= radius * radius && distanceSq < nearestDistanceSq) {
                nearest = { ...contextual, distanceSq };
            }
        }
        return nearest;
    }

    update() {
        const now = performance.now();
        if (now - this.lastTargetRefreshAt >= TARGET_REFRESH_MS) {
            this.lastTargetRefreshAt = now;
            const next = this.findNearest();
            if (next?.id !== this.current?.id || next?.buttonLabel !== this.current?.buttonLabel) {
                this.current = next;
                this.updateUI();
            } else if (next) {
                this.current = next;
            }
        }
        this.updatePromptPosition();
    }

    updateUI() {
        if (this.current) {
            if (this.hint) this.hint.textContent = `E — ${this.current.label}`;
            if (this.button) {
                const verb = String(this.current.buttonLabel || 'MỞ').toUpperCase();
                if (this.keyNode) this.keyNode.textContent = 'E';
                if (this.verbNode) this.verbNode.textContent = verb;
                if (!this.keyNode && !this.verbNode) this.button.textContent = verb;
                this.button.classList.add('interactionAvailable');
                this.button.setAttribute('aria-label', this.current.label || verb);
                this.button.dataset.contextType = String(this.current.type || 'world');
            }
        } else {
            if (this.hint) this.hint.textContent = this.defaultHint;
            if (this.button) {
                this.button.classList.remove('interactionAvailable', 'isOffscreen');
                this.button.removeAttribute('data-context-type');
                this.button.setAttribute('aria-label', 'Không có đối tượng để tương tác');
                this.button.style.removeProperty('--prompt-x');
                this.button.style.removeProperty('--prompt-y');
            }
        }
    }

    updatePromptPosition() {
        if (!this.current || !this.button || !this.camera) return;
        const camera = this.camera.instance || this.camera;
        if (!camera?.isCamera) return;

        this.projectPoint.set(
            Number(this.current.x || 0),
            Number(this.current.promptY ?? this.current.y ?? 2.5),
            Number(this.current.z || 0)
        );
        this.projectPoint.project(camera);

        const inDepth = this.projectPoint.z >= -1 && this.projectPoint.z <= 1;
        const viewportWidth = Math.max(window.innerWidth, 1);
        const viewportHeight = Math.max(window.innerHeight, 1);
        const rawX = (this.projectPoint.x * 0.5 + 0.5) * viewportWidth;
        const rawY = (-this.projectPoint.y * 0.5 + 0.5) * viewportHeight;
        const x = Math.min(viewportWidth - PROMPT_EDGE_X, Math.max(PROMPT_EDGE_X, rawX));
        const y = Math.min(viewportHeight - PROMPT_BOTTOM, Math.max(PROMPT_TOP, rawY));
        const visible = inDepth
            && rawX >= -80 && rawX <= viewportWidth + 80
            && rawY >= -100 && rawY <= viewportHeight + 120;

        this.button.classList.toggle('isOffscreen', !visible);
        if (!visible) return;
        this.button.style.setProperty('--prompt-x', `${Math.round(x)}px`);
        this.button.style.setProperty('--prompt-y', `${Math.round(y)}px`);
    }

    interact() {
        if (!this.current) return false;
        this.onInteract?.(this.current);
        return true;
    }

    dispose() {
        window.removeEventListener('keydown', this.boundKeyDown);
        this.button?.classList.remove('interactionAvailable', 'isOffscreen');
    }
}
