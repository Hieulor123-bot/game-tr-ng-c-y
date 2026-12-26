import { getDeviceProfile } from './DeviceProfile.js';

const REQUEST_COOLDOWN_MS = 450;

function callMaybePromise(fn) {
    try {
        return Promise.resolve(fn?.());
    } catch (error) {
        return Promise.reject(error);
    }
}

/**
 * Mobile browser integration without forced fullscreen.
 *
 * Fullscreen/orientation requests are only made after the player explicitly
 * presses the rotate button. Exiting fullscreen never permanently disables
 * the button, so the player can retry at any time.
 */
export class MobileDisplayMode {
    constructor() {
        this.lastRequestAt = 0;
        this.requestInFlight = false;
        this.telegramPrepared = false;
        this.disposed = false;

        this.boundResize = () => this.applyProfile();
        this.boundViewportResize = () => this.applyProfile();
        this.boundImmersiveRequest = () => {
            this.tryGestureImmersive().catch(() => {});
        };
        this.boundFullscreenChange = () => {
            this.applyProfile();
            // A user may exit fullscreen with the browser controls. Do not keep
            // any one-shot/attempt lock that would make the rotate button dead.
            if (!document.fullscreenElement && !document.webkitFullscreenElement) {
                this.lastRequestAt = 0;
            }
        };

        window.addEventListener('resize', this.boundResize, { passive: true });
        window.addEventListener('orientationchange', this.boundResize, { passive: true });
        window.visualViewport?.addEventListener?.('resize', this.boundViewportResize, { passive: true });
        window.addEventListener('bloom-request-immersive', this.boundImmersiveRequest);
        document.addEventListener('fullscreenchange', this.boundFullscreenChange);
        document.addEventListener('webkitfullscreenchange', this.boundFullscreenChange);

        this.applyProfile();
        this.prepareTelegram();
    }

    applyProfile() {
        const profile = getDeviceProfile();
        const root = document.documentElement;
        root.classList.toggle('mobile-ui', profile.mobile);
        root.classList.toggle('mobile-landscape-ui', profile.mobile && profile.landscape);
        root.classList.toggle('mobile-portrait-ui', profile.mobile && profile.portrait);
        root.classList.toggle('browser-fullscreen', Boolean(document.fullscreenElement || document.webkitFullscreenElement));
    }

    prepareTelegram() {
        if (this.telegramPrepared) return;
        const webApp = window.Telegram?.WebApp;
        if (!webApp) return;
        this.telegramPrepared = true;
        try { webApp.ready?.(); } catch { /* no-op */ }
        try { webApp.expand?.(); } catch { /* no-op */ }
        try { webApp.disableVerticalSwipes?.(); } catch { /* no-op */ }
        // Do not call requestFullscreen here. It caused the first game load to
        // force fullscreen/orientation before the player made a choice.
    }

    async tryGestureImmersive() {
        const profile = getDeviceProfile();
        if (this.disposed || !profile.mobile || this.requestInFlight) return false;

        const now = performance.now();
        if (now - this.lastRequestAt < REQUEST_COOLDOWN_MS) return false;
        this.lastRequestAt = now;

        let success = false;
        try {
            success = await this.requestImmersive({ fromGesture: true });
            return success;
        } finally {
            window.dispatchEvent(new CustomEvent('bloom-immersive-result', {
                detail: { success }
            }));
        }
    }

    async requestImmersive({ fromGesture = false } = {}) {
        const profile = getDeviceProfile();
        if (!profile.mobile || this.disposed || this.requestInFlight || !fromGesture) return false;
        this.requestInFlight = true;

        try {
            this.prepareTelegram();

            const webApp = window.Telegram?.WebApp;
            let requestAccepted = Boolean(document.fullscreenElement || document.webkitFullscreenElement);

            // Call the fullscreen API synchronously from the explicit button
            // gesture. Telegram and normal browser tabs use different APIs.
            if (!requestAccepted && typeof webApp?.requestFullscreen === 'function') {
                try {
                    const result = webApp.requestFullscreen();
                    requestAccepted = true;
                    await Promise.resolve(result);
                } catch {
                    requestAccepted = false;
                }
            }

            if (!requestAccepted) {
                const element = document.documentElement;
                try {
                    if (typeof element.requestFullscreen === 'function') {
                        await element.requestFullscreen();
                        requestAccepted = true;
                    } else if (typeof element.webkitRequestFullscreen === 'function') {
                        await callMaybePromise(() => element.webkitRequestFullscreen());
                        requestAccepted = true;
                    }
                } catch {
                    // iOS browser tabs may reject fullscreen. Portrait mode remains usable.
                }
            }

            const orientation = window.screen?.orientation;
            try {
                if (typeof orientation?.lock === 'function') {
                    await orientation.lock('landscape');
                } else {
                    const legacyLock = window.screen?.lockOrientation
                        || window.screen?.mozLockOrientation
                        || window.screen?.msLockOrientation;
                    requestAccepted = Boolean(legacyLock?.call(window.screen, 'landscape')) || requestAccepted;
                }
            } catch {
                // Orientation lock is optional and unavailable on many iOS browsers.
            }

            this.applyProfile();
            return requestAccepted;
        } finally {
            this.requestInFlight = false;
        }
    }

    dispose() {
        this.disposed = true;
        window.removeEventListener('resize', this.boundResize);
        window.removeEventListener('orientationchange', this.boundResize);
        window.visualViewport?.removeEventListener?.('resize', this.boundViewportResize);
        window.removeEventListener('bloom-request-immersive', this.boundImmersiveRequest);
        document.removeEventListener('fullscreenchange', this.boundFullscreenChange);
        document.removeEventListener('webkitfullscreenchange', this.boundFullscreenChange);
        document.documentElement.classList.remove(
            'mobile-ui',
            'mobile-landscape-ui',
            'mobile-portrait-ui',
            'browser-fullscreen'
        );
    }
}
