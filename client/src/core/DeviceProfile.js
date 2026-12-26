const MOBILE_UA = /Android|webOS|iPhone|iPad|iPod|IEMobile|Opera Mini/i;

export function getDeviceProfile() {
    const telegramPlatform = String(window.Telegram?.WebApp?.platform || '').toLowerCase();
    const telegramMobile = ['android', 'ios'].includes(telegramPlatform);
    const mobileUserAgent = MOBILE_UA.test(navigator.userAgent || '');
    const coarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
    const hasTouch = Number(navigator.maxTouchPoints || 0) > 0;
    const viewportWidth = Math.max(1, Number(window.visualViewport?.width || window.innerWidth || 1));
    const viewportHeight = Math.max(1, Number(window.visualViewport?.height || window.innerHeight || 1));
    const maxViewport = Math.max(viewportWidth, viewportHeight);
    const compactTouchViewport = coarsePointer && hasTouch && maxViewport <= 1100;
    const mobile = telegramMobile || mobileUserAgent || compactTouchViewport;

    return {
        mobile,
        telegramMobile,
        mobileUserAgent,
        coarsePointer,
        hasTouch,
        viewportWidth,
        viewportHeight,
        landscape: viewportWidth > viewportHeight,
        portrait: viewportHeight > viewportWidth
    };
}
