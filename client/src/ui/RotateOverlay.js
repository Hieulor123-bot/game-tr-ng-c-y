import { getDeviceProfile } from '../core/DeviceProfile.js';

export class RotateOverlay {
    constructor() {
        this.busy = false;
        this.element = document.createElement('div');
        this.element.id = 'rotateOverlay';
        this.element.className = 'hidden';
        this.element.innerHTML = `
            <button type="button" class="rotateMiniBtn" aria-label="Thử xoay ngang" title="Xoay ngang">↔</button>`;
        document.body.appendChild(this.element);

        this.miniButton = this.element.querySelector('.rotateMiniBtn');
        this.boundResize = () => this.checkOrientation();
        this.boundStart = (event) => this.requestLandscape(event);
        this.boundResult = () => this.setBusy(false);

        this.miniButton?.addEventListener('click', this.boundStart);
        window.addEventListener('resize', this.boundResize, { passive: true });
        window.addEventListener('orientationchange', this.boundResize, { passive: true });
        window.visualViewport?.addEventListener?.('resize', this.boundResize, { passive: true });
        window.addEventListener('bloom-immersive-result', this.boundResult);

        this.checkOrientation();
    }

    requestLandscape(event) {
        event?.preventDefault?.();
        event?.stopPropagation?.();
        if (this.busy) return;
        this.setBusy(true);
        window.dispatchEvent(new CustomEvent('bloom-request-immersive'));
        // Never leave the button stuck if a WebView swallows the result event.
        window.setTimeout(() => this.setBusy(false), 1400);
    }

    setBusy(value) {
        this.busy = Boolean(value);
        if (this.miniButton) this.miniButton.disabled = this.busy;
    }

    checkOrientation() {
        const profile = getDeviceProfile();
        const visible = profile.mobile && profile.portrait;
        this.element.classList.toggle('hidden', !visible);
        // Do not block the game in portrait. The prompt is compact and optional.
        document.documentElement.classList.toggle('portrait-hint-visible', visible);
        if (!visible) this.setBusy(false);
    }

    dispose() {
        window.removeEventListener('resize', this.boundResize);
        window.removeEventListener('orientationchange', this.boundResize);
        window.visualViewport?.removeEventListener?.('resize', this.boundResize);
        window.removeEventListener('bloom-immersive-result', this.boundResult);
        this.miniButton?.removeEventListener('click', this.boundStart);
        document.documentElement.classList.remove('portrait-hint-visible');
        this.element.remove();
    }
}
