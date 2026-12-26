export class ApiError extends Error {
    constructor(message, { status = 0, code = 'REQUEST_FAILED', data = null } = {}) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
        this.data = data;
    }
}

const TOKEN_STORAGE_KEY = 'bloomAuthToken';

function readStoredToken() {
    try {
        return window.localStorage?.getItem(TOKEN_STORAGE_KEY) || '';
    } catch {
        return '';
    }
}

function storeToken(token) {
    try {
        if (token) window.localStorage?.setItem(TOKEN_STORAGE_KEY, token);
        else window.localStorage?.removeItem(TOKEN_STORAGE_KEY);
    } catch {
        // Telegram/private browsers may block local storage. Keep the in-memory token.
    }
}

export class ApiClient {
    constructor(baseUrl = '') {
        this.baseUrl = baseUrl;
        this.token = readStoredToken();
        this.defaultTimeoutMs = 12000;
    }

    setToken(token) {
        this.token = String(token || '');
        storeToken(this.token);
    }

    getToken() {
        return this.token || readStoredToken();
    }

    async request(endpoint, options = {}) {
        const url = `${this.baseUrl}${endpoint}`;
        const controller = new AbortController();
        const {
            timeoutMs: timeoutOption,
            signal: externalSignal,
            headers: optionHeaders,
            ...fetchOptions
        } = options;
        const timeoutMs = Math.max(1000, Number(timeoutOption || this.defaultTimeoutMs));
        let timedOut = false;
        let externallyAborted = false;
        const timeout = window.setTimeout(() => {
            timedOut = true;
            controller.abort('timeout');
        }, timeoutMs);
        const abortExternal = () => {
            externallyAborted = true;
            controller.abort(externalSignal?.reason || 'external-abort');
        };
        if (externalSignal) {
            if (externalSignal.aborted) abortExternal();
            else externalSignal.addEventListener('abort', abortExternal, { once: true });
        }

        const headers = {
            ...(fetchOptions.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...(this.getToken() ? { Authorization: `Bearer ${this.getToken()}` } : {}),
            ...(optionHeaders || {})
        };

        try {
            const response = await fetch(url, {
                ...fetchOptions,
                headers,
                signal: controller.signal
            });
            const contentType = response.headers.get('content-type') || '';
            const data = contentType.includes('application/json')
                ? await response.json().catch(() => ({}))
                : { message: await response.text().catch(() => '') };

            if (!response.ok) {
                const code = String(data.error || `HTTP_${response.status}`);
                if (response.status === 401) {
                    window.dispatchEvent(new CustomEvent('bloom-auth-required', { detail: { code } }));
                }
                throw new ApiError(data.message || code, {
                    status: response.status,
                    code,
                    data
                });
            }
            return data;
        } catch (error) {
            if (controller.signal.aborted || error?.name === 'AbortError') {
                if (externallyAborted && !timedOut) {
                    throw new ApiError('Yêu cầu đã hủy.', { code: 'REQUEST_ABORTED' });
                }
                throw new ApiError('Yêu cầu quá thời gian. Hãy thử lại.', { code: 'REQUEST_TIMEOUT' });
            }
            if (error instanceof ApiError) throw error;
            throw new ApiError(error?.message || 'Không thể kết nối máy chủ.', { code: 'NETWORK_ERROR' });
        } finally {
            window.clearTimeout(timeout);
            if (externalSignal) externalSignal.removeEventListener('abort', abortExternal);
        }
    }

    authenticateTelegram(initData, signal) {
        return this.request('/api/auth', {
            method: 'POST',
            body: JSON.stringify({ initData }),
            signal
        });
    }

    getMe(signal) { return this.request('/api/game/me', { signal }); }
    getFarmState(signal) { return this.request('/api/farm/state', { signal }); }
    getShop(signal) { return this.request('/api/shop', { signal }); }
    getWallet(signal) { return this.request('/api/wallet', { signal }); }
    getTasks(signal) { return this.request('/api/tasks', { signal }); }
    getVIP(signal) { return this.request('/api/vip', { signal }); }
    getWalletHistory(signal) { return this.request('/api/wallet/history', { signal }); }
    getGearInventory(signal) { return this.request('/api/gears/inventory', { signal }); }
    getBoostState(signal) { return this.request('/api/boost/state', { signal }); }
    getSellPreview(signal) { return this.request('/api/sell/preview', { signal }); }
    sellAllProduce(signal) { return this.request('/api/sell/all', { method: 'POST', body: JSON.stringify({ action_id: this.createActionId('sell-all') }), signal }); }
    sellCropProduce(cropId, signal) { return this.request('/api/sell/crop', { method: 'POST', body: JSON.stringify({ cropId, action_id: this.createActionId('sell-crop') }), signal }); }

    createActionId(prefix = 'action') {
        const uuid = globalThis.crypto?.randomUUID?.();
        return uuid || `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    }

    exchangeCoins(times = 1, signal) {
        return this.request('/api/wallet/exchange', {
            method: 'POST',
            body: JSON.stringify({ times, action_id: this.createActionId('exchange') }),
            signal
        });
    }

    requestWithdraw(payload, signal) {
        return this.request('/api/wallet/withdraw-request', {
            method: 'POST',
            body: JSON.stringify({ ...payload, action_id: this.createActionId('withdraw') }),
            signal
        });
    }


    buyVIP(tierId, signal) {
        return this.request('/api/vip/buy', {
            method: 'POST',
            body: JSON.stringify({ tierId, action_id: this.createActionId('vip') }),
            signal
        });
    }

    claimTask(taskId, signal) {
        return this.request('/api/tasks/claim', {
            method: 'POST',
            body: JSON.stringify({ taskId, action_id: this.createActionId('task') }),
            signal
        });
    }

    redeemAcode(code, signal) {
        return this.request('/api/acode/redeem', {
            method: 'POST',
            body: JSON.stringify({ code, action_id: this.createActionId('acode') }),
            signal
        });
    }

    buyShopItem(itemId, times = 1, signal) {
        return this.request('/api/shop/buy', {
            method: 'POST',
            body: JSON.stringify({ itemId, times, action_id: this.createActionId('buy') }),
            signal
        });
    }

    buyGear(gearId, signal) {
        return this.request('/api/gears/buy', {
            method: 'POST',
            body: JSON.stringify({ gearId, action_id: this.createActionId('gear') }),
            signal
        });
    }

    buyFertilizer(signal) {
        return this.request('/api/boost/fertilizer/buy', {
            method: 'POST',
            body: JSON.stringify({ action_id: this.createActionId('fertilizer') }),
            signal
        });
    }

    applyHeavyWater(plotId, fruitId, signal) {
        return this.request('/api/gears/apply/heavy-water', {
            method: 'POST',
            body: JSON.stringify({ plotId, fruitId, action_id: this.createActionId('heavy-water') }),
            signal
        });
    }

    plantSeed(plotId, seedType, signal) {
        return this.request('/api/farm/plant', {
            method: 'POST',
            body: JSON.stringify({ plotId, seedType, action_id: this.createActionId('plant') }),
            signal
        });
    }

    harvestPlot(plotId, signal) {
        return this.request('/api/farm/harvest', {
            method: 'POST',
            body: JSON.stringify({ plotId, action_id: this.createActionId('harvest') }),
            signal
        });
    }

    clearWitheredPlot(plotId, signal) {
        return this.request('/api/farm/clear', {
            method: 'POST',
            body: JSON.stringify({ plotId, action_id: this.createActionId('clear-plot') }),
            signal
        });
    }
}

export const apiClient = new ApiClient();
