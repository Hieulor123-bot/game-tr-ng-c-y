import { getIconMarkup } from './IconSet.js';
import { getDeviceProfile } from '../core/DeviceProfile.js';

const TOAST_DURATION_MS = 2400;
const TOAST_EXIT_MS = 180;

export class ToastManager {
    constructor() {
        this.container = document.createElement('div');
        this.container.className = 'toastStack';
        this.container.setAttribute('aria-live', 'polite');
        document.body.appendChild(this.container);
        this.records = new Map();
        this.boundToast = (event) => this.show(event.detail?.message, event.detail?.type);
        window.addEventListener('bloom-toast', this.boundToast);
    }

    getMaxVisible() {
        return getDeviceProfile().mobile ? 2 : 4;
    }

    scheduleRemoval(record) {
        window.clearTimeout(record.hideTimer);
        window.clearTimeout(record.removeTimer);
        record.hideTimer = window.setTimeout(() => {
            record.toast.classList.remove('visible');
            record.removeTimer = window.setTimeout(() => this.removeRecord(record), TOAST_EXIT_MS);
        }, TOAST_DURATION_MS);
    }

    removeRecord(record) {
        if (!record) return;
        window.clearTimeout(record.hideTimer);
        window.clearTimeout(record.removeTimer);
        record.toast.remove();
        if (this.records.get(record.key) === record) this.records.delete(record.key);
    }

    trimOverflow() {
        const maxVisible = this.getMaxVisible();
        while (this.container.children.length > maxVisible) {
            const oldest = this.container.firstElementChild;
            const record = [...this.records.values()].find((item) => item.toast === oldest);
            if (record) this.removeRecord(record);
            else oldest?.remove();
        }
    }

    show(message, type = 'info') {
        const normalizedMessage = String(message || '').trim();
        if (!normalizedMessage) return;
        const normalizedType = String(type || 'info');
        const key = `${normalizedType}\u0000${normalizedMessage}`;
        const existing = this.records.get(key);

        if (existing?.toast?.isConnected) {
            existing.count += 1;
            existing.copy.textContent = normalizedMessage;
            existing.repeat.textContent = existing.count > 1 ? `×${existing.count}` : '';
            existing.toast.classList.remove('toastPulse');
            existing.toast.classList.add('toastPulse', 'visible');
            this.container.appendChild(existing.toast);
            this.scheduleRemoval(existing);
            return;
        }

        const toast = document.createElement('div');
        const iconName = normalizedType === 'success' ? 'tasks' : normalizedType === 'error' ? 'close' : 'leaf';
        const icon = document.createElement('span');
        const copy = document.createElement('span');
        const repeat = document.createElement('span');
        toast.className = `toast ${normalizedType}`;
        toast.setAttribute('role', normalizedType === 'error' ? 'alert' : 'status');
        icon.className = 'toastIcon';
        icon.innerHTML = getIconMarkup(iconName);
        copy.className = 'toastCopy';
        copy.textContent = normalizedMessage;
        repeat.className = 'toastRepeat';
        toast.append(icon, copy, repeat);
        this.container.appendChild(toast);

        const record = {
            key,
            toast,
            copy,
            repeat,
            count: 1,
            hideTimer: 0,
            removeTimer: 0
        };
        this.records.set(key, record);
        this.trimOverflow();
        requestAnimationFrame(() => toast.classList.add('visible'));
        this.scheduleRemoval(record);
    }

    dispose() {
        window.removeEventListener('bloom-toast', this.boundToast);
        for (const record of this.records.values()) this.removeRecord(record);
        this.records.clear();
        this.container.remove();
    }
}
