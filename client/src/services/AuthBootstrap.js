import { apiClient } from './ApiClient.js';

const AUTH_EVENT = 'bloom-auth-success';
let pendingAuthentication = null;

function waitForBloomAuthApi(timeoutMs = 5000) {
    if (window.BloomAuth) return Promise.resolve(window.BloomAuth);
    return new Promise((resolve) => {
        const started = performance.now();
        const timer = window.setInterval(() => {
            if (window.BloomAuth || performance.now() - started > timeoutMs) {
                window.clearInterval(timer);
                resolve(window.BloomAuth || null);
            }
        }, 50);
    });
}

function createAuthError(code, message) {
    const error = new Error(message || code);
    error.code = code;
    return error;
}

async function authenticateOnce({ timeoutMs = 180000 } = {}) {
    if (document.querySelector('meta[name="local-farm"]')) {
        const {token}=await apiClient.authenticateTelegram('');
        apiClient.setToken(token);
        return token;
    }
    const existing = apiClient.getToken();
    if (existing) return existing;

    const telegram = window.Telegram?.WebApp;
    const initData = String(telegram?.initData || '');
    if (initData) {
        telegram.ready?.();
        telegram.expand?.();
        try {
            const result = await apiClient.authenticateTelegram(initData);
            const token = String(result?.token || '');
            if (!token) throw createAuthError('AUTH_TOKEN_MISSING', 'Máy chủ không trả token đăng nhập.');
            apiClient.setToken(token);
            return token;
        } catch (error) {
            throw createAuthError(
                error?.code || 'TELEGRAM_AUTH_FAILED',
                error?.message || 'Không thể xác thực Telegram. Hãy mở lại game từ bot.'
            );
        }
    }

    const bloomAuth = await waitForBloomAuthApi();
    if (!bloomAuth?.showLogin) {
        throw createAuthError('AUTH_UI_NOT_READY', 'Không tải được màn hình đăng nhập. Hãy tải lại trang.');
    }
    bloomAuth.showLogin();

    return new Promise((resolve, reject) => {
        let timer = 0;
        const cleanup = () => {
            window.removeEventListener(AUTH_EVENT, onSuccess);
            window.removeEventListener('bloom-auth-cancelled', onCancel);
            if (timer) window.clearTimeout(timer);
        };
        const onSuccess = (event) => {
            const token = String(event.detail?.token || '');
            if (!token) return;
            cleanup();
            apiClient.setToken(token);
            resolve(token);
        };
        const onCancel = () => {
            cleanup();
            reject(createAuthError('AUTH_CANCELLED', 'Đăng nhập đã bị hủy.'));
        };

        window.addEventListener(AUTH_EVENT, onSuccess);
        window.addEventListener('bloom-auth-cancelled', onCancel);
        timer = window.setTimeout(() => {
            cleanup();
            reject(createAuthError('AUTH_TIMEOUT', 'Đăng nhập quá thời gian. Hãy thử lại.'));
        }, timeoutMs);
    });
}

export class AuthBootstrap {
    static async ensureAuthenticated(options = {}) {
        const existing = apiClient.getToken();
        if (existing && !document.querySelector('meta[name=local-farm]')) return existing;

        if (!pendingAuthentication) {
            pendingAuthentication = authenticateOnce(options).finally(() => {
                pendingAuthentication = null;
            });
        }
        return pendingAuthentication;
    }
}
