import {portrait} from './IconSet.js';
import {orchard,work,bindInventory,performanceLine} from './Orchard.js';
import { apiClient } from '../services/ApiClient.js';
import { getIconMarkup } from './IconSet.js';
import { getCropVisual } from '../data/cropVisuals.js';

const number = (value) => Number(value || 0).toLocaleString('vi-VN');
const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
}[char]));

function seedDisplayName(value) {
    const base = String(value || 'Hạt giống').replace(/\s+(seed|hạt giống)$/i, '').trim();
    return base ? `Hạt giống ${base}` : 'Hạt giống';
}

function normalizeRarityKey(value) {
    const key = String(value || 'common').trim().toLowerCase();
    if (key === 'uncommon') return 'rare';
    return ['common', 'rare', 'epic', 'legendary'].includes(key) ? key : 'common';
}

function rarityBadge(value, key = value) {
    const rarityKey = normalizeRarityKey(key);
    const label = String(value || rarityKey.charAt(0).toUpperCase() + rarityKey.slice(1));
    return `<span class="rarityBadge rarity-${rarityKey}">${escapeHtml(label)}</span>`;
}

function formatPlantQuota(planted, limit) {
    return limit !== null && limit !== undefined && Number.isFinite(Number(limit))
        ? `Đang trồng: ${number(planted)}/${number(limit)}`
        : `Đang trồng: ${number(planted)} · Không giới hạn`;
}

const GEAR_PRESENTATION = {
    heavy_water_can: {
        icon: 'watering',
        tone: 'water',
        description: 'Dùng lên quả chín để tăng 12% cân nặng. Không thể tạo mốc MAX 0,3%.'
    },
    atomic_lens: {
        icon: 'lens',
        tone: 'atomic',
        description: 'Trang bị vĩnh viễn, tăng cơ hội nhân ba cân nặng khi quả xuất hiện.'
    },
    lucky_picker: {
        icon: 'glove',
        tone: 'lucky',
        description: 'Trang bị vĩnh viễn, nâng nhẹ sàn cân nặng thường mà không tăng tỉ lệ MAX.'
    },
    growth_sprinkler: {
        icon: 'sprinkler',
        tone: 'growth',
        description: 'Vòi phun vĩnh viễn, tự giảm thời gian lớn của mọi cây mới trồng.'
    }
};

function formatDuration(ms) {
    const seconds = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
    if (seconds < 60) return `${seconds} giây`;
    const minutes = Math.ceil(seconds / 60);
    return `${minutes} phút`;
}

function formatChance(value) {
    const percent = Math.max(0, Math.min(100, Number(value || 0) * 100));
    return `${percent.toLocaleString('vi-VN', { minimumFractionDigits: percent < 1 ? 1 : 0, maximumFractionDigits: 1 })}%`;
}

function formatRefreshCountdown(ms) {
    const totalSeconds = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function rotationRemainingMs(rotation) {
    const direct = Number(rotation?.remainingMs);
    if (Number.isFinite(direct)) return Math.max(0, direct);
    const endsAt = Number(rotation?.endsAt);
    const serverNow = Number(rotation?.serverNow);
    if (Number.isFinite(endsAt) && Number.isFinite(serverNow)) return Math.max(0, endsAt - serverNow);
    return 0;
}

export class PanelManager {
    constructor({
        onDataChanged,
        getCropMeta,
        onQualityChanged,
        onEnvironmentEffectsChanged,
        getSettingsState,
        onPanelStateChanged,
        onGearSelected,
        getActiveGear
    } = {}) {
        this.panel = document.getElementById('panel');
        this.content = document.getElementById('panelContent');
        this.onDataChanged = onDataChanged;
        this.getCropMeta = typeof getCropMeta === 'function' ? getCropMeta : ((id) => ({ id, name: id }));
        this.onQualityChanged = onQualityChanged;
        this.onEnvironmentEffectsChanged = onEnvironmentEffectsChanged;
        this.getSettingsState = getSettingsState;
        this.onPanelStateChanged = typeof onPanelStateChanged === 'function' ? onPanelStateChanged : null;
        this.onGearSelected = typeof onGearSelected === 'function' ? onGearSelected : null;
        this.getActiveGear = typeof getActiveGear === 'function' ? getActiveGear : (() => null);
        this.requestController = null;
        this.requestSequence = 0;
        this.activePanelType = null;
        this.shopCountdownTimer = null;
        this.shopCountdownDeadline = 0;
        this.confirmationResolver = null;
        this.boundContentClick = (event) => this.onContentClick(event);
        this.boundContentChange = (event) => this.onContentChange(event);
        this.content?.addEventListener('click', this.boundContentClick);
        this.content?.addEventListener('change', this.boundContentChange);
    }

    clearShopCountdown() {
        if (this.shopCountdownTimer) clearInterval(this.shopCountdownTimer);
        this.shopCountdownTimer = null;
        this.shopCountdownDeadline = 0;
    }

    startShopCountdown(type, rotation) {
        this.clearShopCountdown();
        const remainingMs = rotationRemainingMs(rotation);
        if (!remainingMs) return;

        this.shopCountdownDeadline = Date.now() + remainingMs;
        const tick = () => {
            const left = Math.max(0, this.shopCountdownDeadline - Date.now());
            const label = this.content?.querySelector?.('[data-shop-countdown]');
            if (label) label.textContent = formatRefreshCountdown(left);

            if (left > 0) return;
            this.clearShopCountdown();
            if (this.activePanelType === type && !this.panel?.classList.contains('hidden')) {
                queueMicrotask(() => this.openPanel(type));
            }
        };

        this.shopCountdownTimer = setInterval(tick, 1000);
    }

    refreshBanner(rotation, note) {
        const remaining = rotationRemainingMs(rotation);
        return `<div class="shopRefreshBar"><span>Làm mới sau</span><strong data-shop-countdown>${formatRefreshCountdown(remaining)}</strong><small>${escapeHtml(note)}</small></div>`;
    }

    // Preserve matching nodes, keyboard focus, native scroll and animation state.
    patch(html) {
        const template=document.createElement('template');template.innerHTML=html;
        function sync(a,b){
            if(a.isEqualNode(b))return;
            if(a.nodeName!==b.nodeName){a.replaceWith(b.cloneNode(true));return}
            if(a.nodeType===3){a.nodeValue=b.nodeValue;return}
            if(a.attributes){
                for(const x of [...a.attributes])if(!b.hasAttribute(x.name))a.removeAttribute(x.name);
                for(const x of b.attributes)if(a.getAttribute(x.name)!==x.value)a.setAttribute(x.name,x.value);
            }
            merge(a,b);
        }
        function merge(a,b){
            while(a.childNodes.length>b.childNodes.length)a.lastChild.remove();
            [...b.childNodes].forEach((n,i)=>a.childNodes[i]?sync(a.childNodes[i],n):a.append(n.cloneNode(true)));
        }
        merge(this.content,template.content);
    }

    emitPanelState(open, type = this.activePanelType) {
        window.dispatchEvent(new CustomEvent('bloom-panel-state', {
            detail: { open: Boolean(open), type: type || null }
        }));
    }

    close() {
        this.resolveConfirmation(false);
        const previousType = this.activePanelType;
        this.requestSequence += 1;
        this.requestController?.abort();
        this.requestController = null;
        this.activePanelType = null;
        this.clearShopCountdown();
        this.panel?.classList.add('hidden');
        this.panel?.removeAttribute('aria-busy');
        this.onPanelStateChanged?.(false);
        this.emitPanelState(false, previousType);
    }

    async openPanel(type) {
        if (!this.panel || !this.content) return;
        this.clearShopCountdown();
        const same=this.activePanelType===type&&this.content.children.length>0;
        this.activePanelType = type;this.panel.dataset.page=type;
        if(!same)this.content.scrollTop=0;
        this.requestController?.abort();
        const controller = new AbortController();
        const requestId = ++this.requestSequence;
        this.requestController = controller;
        this.panel.classList.remove('hidden');
        this.panel.setAttribute('aria-busy', 'true');
        this.onPanelStateChanged?.(true);
        this.emitPanelState(true, type);
        if(!same)this.content.innerHTML = '<div class="panelState"><div class="panelSpinner"></div><p>Đang tải...</p></div>';
        try {
            const renderer = {
                decor: () => orchard(this,controller.signal,true),
                orchard: () => orchard(this,controller.signal),
                shop: () => this.renderShop(controller.signal),
                bag: () => this.renderBag(controller.signal),
                gear: () => this.renderGear(controller.signal),
                wallet: () => this.renderWallet(controller.signal),
                history: () => this.renderHistory(controller.signal),
                vip: () => this.renderVIP(controller.signal),
                sell: () => this.renderSell(controller.signal),
                tasks: () => this.renderTasks(controller.signal),
                settings: () => this.renderSettings()
            }[type];
            const html = renderer ? await renderer() : this.emptyState('Mục này đang được phát triển.');
            if (controller.signal.aborted || requestId !== this.requestSequence) return;
            if(same)this.patch(html);else this.content.innerHTML = html;
            if(type==='bag')bindInventory(this.content);
        } catch (error) {
            if (controller.signal.aborted || requestId !== this.requestSequence || error?.code === 'REQUEST_ABORTED') return;
            this.content.innerHTML = `<div class="panelState errorState"><h3>Không tải được</h3><p>${escapeHtml(error?.message || 'Có lỗi xảy ra.')}</p></div>`;
        } finally {
            if (requestId === this.requestSequence) this.panel.removeAttribute('aria-busy');
        }
    }

    resolveConfirmation(accepted) {
        const resolver = this.confirmationResolver;
        this.confirmationResolver = null;
        this.content?.querySelector?.('.gameConfirmOverlay')?.remove();
        resolver?.(Boolean(accepted));
    }

    confirmInGame({ title = 'Xác nhận', message = '', confirmLabel = 'ĐỒNG Ý', cancelLabel = 'HỦY', tone = 'sell' } = {}) {
        this.resolveConfirmation(false);
        return new Promise((resolve) => {
            this.confirmationResolver = resolve;
            const overlay = document.createElement('div');
            overlay.className = `gameConfirmOverlay confirmTone-${tone}`;
            overlay.innerHTML = `<section class="gameConfirmCard" role="dialog" aria-modal="true" aria-labelledby="gameConfirmTitle">
                <div class="gameConfirmNpc" aria-hidden="true">👩‍🌾</div>
                <small>${tone==='decor'?'TRANG TRÍ':'NPC SELL'}</small>
                <h3 id="gameConfirmTitle">${escapeHtml(title)}</h3>
                <p>${escapeHtml(message)}</p>
                <div class="gameConfirmActions">
                    <button type="button" data-confirm-cancel>${escapeHtml(cancelLabel)}</button>
                    <button type="button" class="primary" data-confirm-accept>${escapeHtml(confirmLabel)}</button>
                </div>
            </section>`;
            this.content?.appendChild(overlay);
            requestAnimationFrame(() => overlay.classList.add('isVisible'));
        });
    }

    onContentChange(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;

        if(target.matches('#farCrops,#qualitySelect,#fpsLimit'))this.content.querySelector('#savePerf')?.remove();
        if(target.matches('#farCrops')){window.game.farCrops.set(target.checked);window.game.gameLoop.resetStats();window.game.gameLoop.panelFrameRendered=false;this.content.querySelector(".measure").textContent=performanceLine();return}
        if(target.matches('#fpsLimit')){window.game.gameLoop.setLimit(target.value);this.content.querySelector(".measure").textContent=performanceLine();return}
        if (target.matches('#qualitySelect')) {
            const quality = target.value;
            const applied = this.onQualityChanged?.(quality) || window.game?.setGraphicsQuality?.(quality);
            this.content.querySelector('.measure').textContent=performanceLine();
            const label = target.options?.[target.selectedIndex]?.text || quality;
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: { type: 'info', message: `Đồ họa: ${label}${applied?.shadows === false ? ' · Tắt bóng đổ' : ''}` }
            }));
            return;
        }

        if (target.matches('#environmentEffectsToggle')) {
            const enabled = Boolean(target.checked);
            this.onEnvironmentEffectsChanged?.(enabled) ?? window.game?.setEnvironmentEffects?.(enabled);
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: { type: 'info', message: enabled ? 'Đã bật hiệu ứng môi trường.' : 'Đã tắt hiệu ứng môi trường để giảm lag.' }
            }));
        }
    }

    async onContentClick(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;

        if(target.closest('#savePerf')){
            const {stats}=window.game.gameLoop;
            if(!stats.frames)return;
            const link=document.createElement('a');
            link.href=URL.createObjectURL(new Blob([JSON.stringify(stats,null,2)],{type:'application/json'}));
            link.download='BloomGarden-V8-performance.json';
            link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),3000);
            return;
        }
        const workButton=target.closest('[data-work]');
        if(workButton?.dataset.work==='style'&&workButton.dataset.style==='mint'&&!this.offer?.orchard?.mint&&!await this.confirmInGame({tone:'decor',title:'Mua viền Bạc hà?',message:'Dùng 80 xu để mở khóa và áp dụng cho các luống.',confirmLabel:'Mua · 80 xu'}))return;
        if(workButton)return work(this,workButton);
        if (target.closest('[data-confirm-accept]')) {
            this.resolveConfirmation(true);
            return;
        }
        if (target.closest('[data-confirm-cancel]') || target.classList.contains('gameConfirmOverlay')) {
            this.resolveConfirmation(false);
            return;
        }

        const exchangeButton = target.closest('[data-wallet-exchange]');
        if (exchangeButton && !exchangeButton.disabled) {
            const times = Number(this.content.querySelector('#exchangeTimes')?.value || 1);
            await this.runPanelAction(exchangeButton, () => apiClient.exchangeCoins(times, this.requestController?.signal), {
                success: result => result.message || 'Đổi Xu thành công.',
                refresh: 'wallet',
                source: 'wallet-exchange'
            });
            return;
        }

        const withdrawButton = target.closest('[data-wallet-withdraw]');
        if (withdrawButton && !withdrawButton.disabled) {
            const value = id => String(this.content.querySelector(id)?.value || '').trim();
            const method = value('#withdrawMethod') || 'bank';
            const payload = {
                amountVND: Number(value('#withdrawAmount')),
                method,
                accountInfo: {
                    bankName: method === 'bank' ? value('#withdrawBank') : method.toUpperCase(),
                    account: value('#withdrawAccount'),
                    name: value('#withdrawName')
                }
            };
            await this.runPanelAction(withdrawButton, () => apiClient.requestWithdraw(payload, this.requestController?.signal), {
                success: result => `Đã tạo lệnh ${result.withdraw?.orderCode || ''}.`,
                refresh: 'wallet',
                source: 'wallet-withdraw'
            });
            return;
        }

        const vipButton = target.closest('[data-vip-buy]');
        if (vipButton && !vipButton.disabled) {
            await this.runPanelAction(vipButton, () => apiClient.buyVIP(vipButton.dataset.vipBuy, this.requestController?.signal), {
                success: result => `Đã kích hoạt ${result.vip?.name || 'VIP'}.`,
                refresh: 'vip',
                source: 'vip-buy'
            });
            return;
        }

        const taskButton = target.closest('[data-task-claim]');
        if (taskButton && !taskButton.disabled) {
            await this.runPanelAction(taskButton, () => apiClient.claimTask(taskButton.dataset.taskClaim, this.requestController?.signal), {
                success: result => `Đã nhận ${number(result.reward || 0)} Xu.`,
                refresh: 'tasks',
                source: 'task-claim'
            });
            return;
        }

        const acodeButton = target.closest('[data-acode-redeem]');
        if (acodeButton && !acodeButton.disabled) {
            const code = String(this.content.querySelector('#acodeInput')?.value || '').trim();
            if (!code) return;
            await this.runPanelAction(acodeButton, () => apiClient.redeemAcode(code, this.requestController?.signal), {
                success: () => 'Nhận quà Acode thành công.',
                refresh: 'settings',
                source: 'acode-redeem'
            });
            return;
        }

        const sellAllButton = target.closest('[data-sell-all]');
        if (sellAllButton && !sellAllButton.disabled) {
            const count = Number(sellAllButton.dataset.count || 0);
            const weight = Number(sellAllButton.dataset.weight || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
            const coins = number(sellAllButton.dataset.coins || 0);
            if (!await this.confirmInGame({ title: 'Bán toàn bộ nông sản?', message: `Bán ${count} quả · ${weight} kg để nhận ${coins} Xu?`, confirmLabel: `BÁN · ${coins} XU` })) return;
            sellAllButton.disabled = true;
            try {
                const result = await apiClient.sellAllProduce(this.requestController?.signal);
                this.onDataChanged?.(result, { source: 'sell-all' });
                window.dispatchEvent(new CustomEvent('bloom-toast', { detail: { type: 'success', message: `Đã bán ${result.sold?.totalCount || count} quả, nhận ${number(result.sold?.totalCoins || 0)} Xu.` } }));
                await this.openPanel('sell');
            } catch (error) {
                window.dispatchEvent(new CustomEvent('bloom-toast', { detail: { type: 'error', message: error?.message || 'Không thể bán nông sản.' } }));
                sellAllButton.disabled = false;
            }
            return;
        }

        const sellCropButton = target.closest('[data-sell-crop]');
        if (sellCropButton && !sellCropButton.disabled) {
            const label = sellCropButton.dataset.label || 'nông sản';
            const count = Number(sellCropButton.dataset.count || 0);
            const weight = Number(sellCropButton.dataset.weight || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
            const coins = number(sellCropButton.dataset.coins || 0);
            if (!await this.confirmInGame({ title: `Bán ${label}?`, message: `${count} quả · ${weight} kg · nhận ${coins} Xu`, confirmLabel: `BÁN · ${coins} XU` })) return;
            sellCropButton.disabled = true;
            try {
                const result = await apiClient.sellCropProduce(sellCropButton.dataset.sellCrop, this.requestController?.signal);
                this.onDataChanged?.(result, { source: 'sell-crop' });
                window.dispatchEvent(new CustomEvent('bloom-toast', { detail: { type: 'success', message: `Đã bán ${label}, nhận ${number(result.sold?.coins || 0)} Xu.` } }));
                await this.openPanel('sell');
            } catch (error) {
                window.dispatchEvent(new CustomEvent('bloom-toast', { detail: { type: 'error', message: error?.message || 'Không thể bán nông sản.' } }));
                sellCropButton.disabled = false;
            }
            return;
        }
        const equipButton = target.closest('[data-equip-gear]');
        if (equipButton && !equipButton.disabled) {
            const gearId = equipButton.dataset.equipGear;
            const activeGear = this.onGearSelected?.(gearId);
            this.close();
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: {
                    type: 'info',
                    message: activeGear
                        ? 'Đã chọn Bình Tưới. Chạm vào cây chín để tăng cân nặng.'
                        : 'Đã bỏ chọn Bình Tưới.'
                }
            }));
            return;
        }

        const gearButton = target.closest('[data-buy-gear]');
        if (gearButton && !gearButton.disabled) {
            await this.handleGearPurchase(gearButton);
            return;
        }

        const fertilizerButton = target.closest('[data-buy-fertilizer]');
        if (fertilizerButton && !fertilizerButton.disabled) {
            await this.handleFertilizerPurchase(fertilizerButton);
            return;
        }

        const buyButton = target.closest('[data-buy-item]');
        if (!buyButton || buyButton.disabled) return;
        buyButton.disabled = true;
        const original = buyButton.textContent;
        buyButton.textContent = 'ĐANG MUA...';
        try {
            const signal = this.requestController?.signal;
            const result = await apiClient.buyShopItem(buyButton.dataset.buyItem, 1, signal);
            this.onDataChanged?.(result, { source: 'shop-buy' });
            const crop = this.getCropMeta(result.bought?.seedId);
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: { type: 'success', message: `Đã mua ${crop?.name || 'hạt giống'} ×${result.bought?.qty || 1}.` }
            }));
            if (!signal?.aborted && this.content?.isConnected) {const html=await this.renderShop(signal);if(!signal.aborted)this.patch(html);}
        } catch (error) {
            if (error?.code === 'REQUEST_ABORTED') return;
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: { type: 'error', message: error?.message || 'Không thể mua vật phẩm.' }
            }));
            buyButton.disabled = false;
            buyButton.textContent = original;
        }
    }

    async runPanelAction(button, request, { success, refresh, source } = {}) {
        button.disabled = true;
        const original = button.textContent;
        button.textContent = 'ĐANG XỬ LÝ...';
        try {
            const result = await request();
            this.onDataChanged?.(result, { source });
            const message = typeof success === 'function' ? success(result) : success;
            window.dispatchEvent(new CustomEvent('bloom-toast', { detail: { type: 'success', message: message || 'Thành công.' } }));
            if (refresh && this.activePanelType === refresh && this.content?.isConnected) {
                const renderer = refresh === 'wallet' ? this.renderWallet.bind(this)
                    : refresh === 'vip' ? this.renderVIP.bind(this)
                        : refresh === 'tasks' ? this.renderTasks.bind(this)
                            : refresh === 'settings' ? this.renderSettings.bind(this)
                                : null;
                if (renderer) {const signal=this.requestController?.signal;const html=await renderer(signal);if(!signal?.aborted)this.patch(html);}
            }
            return result;
        } catch (error) {
            if (error?.code !== 'REQUEST_ABORTED') {
                window.dispatchEvent(new CustomEvent('bloom-toast', { detail: { type: 'error', message: error?.message || 'Không thể xử lý.' } }));
            }
            button.disabled = false;
            button.textContent = original;
            return null;
        }
    }

    async handleGearPurchase(button) {
        button.disabled = true;
        const original = button.textContent;
        button.textContent = 'ĐANG XỬ LÝ...';
        try {
            const signal = this.requestController?.signal;
            const result = await apiClient.buyGear(button.dataset.buyGear, signal);
            this.onDataChanged?.(result, { source: 'gear-buy' });
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: { type: 'success', message: result.message || 'Đã cập nhật Gear.' }
            }));
            if (!signal?.aborted && this.content?.isConnected) {const html=await this.renderGear(signal);if(!signal.aborted)this.patch(html);}
        } catch (error) {
            if (error?.code === 'REQUEST_ABORTED') return;
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: { type: 'error', message: error?.message || 'Không thể mua Gear.' }
            }));
            button.disabled = false;
            button.textContent = original;
        }
    }

    async handleFertilizerPurchase(button) {
        button.disabled = true;
        const original = button.textContent;
        button.textContent = 'ĐANG KÍCH HOẠT...';
        try {
            const signal = this.requestController?.signal;
            const result = await apiClient.buyFertilizer(signal);
            this.onDataChanged?.(result, { source: 'fertilizer-buy' });
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: { type: 'success', message: result.message || 'Đã kích hoạt phân bón.' }
            }));
            if (!signal?.aborted && this.content?.isConnected) {const html=await this.renderGear(signal);if(!signal.aborted)this.patch(html);}
        } catch (error) {
            if (error?.code === 'REQUEST_ABORTED') return;
            window.dispatchEvent(new CustomEvent('bloom-toast', {
                detail: { type: 'error', message: error?.message || 'Không thể kích hoạt phân bón.' }
            }));
            button.disabled = false;
            button.textContent = original;
        }
    }

    panelHeading(icon, eyebrow, title, aside = '') {
        return `<div class="panelTitle"><div class="panelTitleMain"><span class="panelTitleIcon">${getIconMarkup(icon)}</span><div><small>${escapeHtml(eyebrow)}</small><h2>${escapeHtml(title)}</h2></div></div>${aside}</div>`;
    }

    emptyState(message, icon = 'seed') {
        return `<div class="panelState"><div class="emptyPlant">${getIconMarkup(icon, 'emptyStateIcon')}</div><p>${escapeHtml(message)}</p></div>`;
    }

    async renderShop(signal) {
        const data = await apiClient.getShop(signal);
        const items = data.items || [];
        const wallet = data.wallet || {};
        this.startShopCountdown('shop', data.rotation);

        return `${this.panelHeading('seed', 'Bloom Market', 'Cửa hàng hạt giống', `<div class="walletChips"><span>${getIconMarkup('leaf')} ${number(wallet.earnedCoins)}</span><span>${getIconMarkup('gem')} ${number(wallet.paidGems)}</span></div>`)}
            ${this.refreshBanner(data.rotation, 'Tồn kho là giới hạn mua cá nhân trong mỗi đợt 5 phút.')}
            ${items.length ? `<div class="shopGrid">${items.map((item) => {
                const crop = this.getCropMeta(item.seedId);
                const visual = getCropVisual(item.seedId);
                const owned = Number(data.inventory?.seeds?.[item.seedId] || 0);
                const emoji = crop?.icon || visual.emoji;
                const growMinutes = Math.max(1, Math.ceil(Number(item.growMs || 0) / 60000));
                const priceIcon = item.currency === 'paidGems' ? getIconMarkup('gem', 'priceIcon') : getIconMarkup('leaf', 'priceIcon');
                const priceLabel = item.currency === 'paidGems' ? 'Gem' : 'Xu';
                const available = Boolean(item.availableThisRotation);
                const buyBtnLabel = !available
                    ? 'KHÔNG CÓ'
                    : item.stock <= 0
                        ? 'HẾT LƯỢT'
                        : !item.unlocked
                            ? `CẦN LV.${number(item.unlockLevel)}`
                            : !item.affordable
                                ? (item.currency === 'paidGems' ? 'THIẾU GEM' : 'THIẾU XU')
                                : 'MUA NGAY';
                const rarityKey = normalizeRarityKey(item.rarityKey || item.rarity);
                const regrowText = Number(item.regrowMs || 0) > 0
                    ? ` · mọc lại ${Math.max(1, Math.ceil(Number(item.regrowMs) / 60000))} phút`
                    : '';
                const quotaText = formatPlantQuota(item.plantedCount, item.plantLimit);
                return `<article class="shopCard rarityCard rarity-${rarityKey} ${available ? '' : 'isUnavailable'}" style="--seed-color:${visual.color};--seed-accent:${visual.accent}">
                    <div class="shopIcon" aria-hidden="true">${portrait(item.seedId)}</div>
                    <div class="shopCardBody">
                        <div class="shopCardTitleRow"><h3>${escapeHtml(seedDisplayName(crop?.name || item.name))}</h3>${rarityBadge(item.rarity, rarityKey)}</div>
                        <p>${growMinutes} phút lớn${regrowText}</p>
                        <small>${number(item.yieldMin)}–${number(item.yieldMax)} sản phẩm · ${number(item.pricePerKg)} Xu/kg</small>
                        <small>Tối đa ${Number(item.maxWeightKg || 0).toFixed(2)} kg</small>
                        <small class="shopChance">Xuất hiện: ${formatChance(item.availabilityChance)} · Còn ${number(item.stock)} lượt mua</small>
                        ${item.adminBypass && !item.unlockedByLevel ? '<small class="adminShopBypass">🔑 Admin test: đã bỏ qua khóa cấp</small>' : ''}
                        <small class="plantQuota ${item.plantLimitReached ? 'limitReached' : ''}">${escapeHtml(quotaText)}</small>
                        <small>Sở hữu: ${number(owned)} hạt · Gói +${number(item.qty || 1)}</small>
                    </div>
                    <div class="shopCardFooter">
                        <strong title="${priceLabel}">${number(item.price)} ${priceIcon}</strong>
                        <button type="button" data-buy-item="${escapeHtml(item.itemId)}" ${item.canBuy ? '' : 'disabled'}>${buyBtnLabel}</button>
                    </div>
                </article>`;
            }).join('')}</div>` : this.emptyState('Cửa hàng chưa có gói hạt giống nào.', 'shop')}`;
    }

    async renderGear(signal) {
        const [gearData, boostData] = await Promise.all([
            apiClient.getGearInventory(signal),
            apiClient.getBoostState(signal)
        ]);
        const rotation = gearData.rotation || boostData.rotation;
        this.startShopCountdown('gear', rotation);

        const gearItems = Object.values(gearData.shop || {});
        const fertilizer = boostData.fertilizer || {};
        const fertilizerActive = Boolean(boostData.fertilizerActive);
        const fertilizerStatus = fertilizerActive
            ? `Đang hoạt động · còn ${formatDuration(boostData.timeLeftMs)}`
            : 'Chưa kích hoạt';

        const gearCards = gearItems.map((item) => {
            const presentation = GEAR_PRESENTATION[item.id] || {
                icon: 'gear',
                tone: 'default',
                description: item.effect || 'Trang bị hỗ trợ nông trại.'
            };
            const owned = Number(item.owned || 0);
            const levelLabel = item.type === 'consumable'
                ? `Đang có: ${number(owned)}`
                : `Cấp ${number(item.level || 0)}/${number(item.maxLevel || 1)}`;
            const price = item.nextPriceGems ?? item.priceGems;
            const available = Boolean(item.availableThisRotation);
            const disabled = Boolean(!item.canBuy || item.isMaxed || !Number.isFinite(Number(price)));
            const buttonText = item.buttonText || (item.isMaxed
                ? 'ĐÃ TỐI ĐA'
                : !available
                    ? 'KHÔNG CÓ TRONG ĐỢT'
                    : item.stock <= 0
                        ? 'HẾT LƯỢT MUA'
                        : (item.type === 'consumable' ? `MUA ${number(price)} GEM` : (owned > 0 ? `NÂNG CẤP · ${number(price)} GEM` : `MUA · ${number(price)} GEM`)));
            return `<article class="gearCard gearTone-${escapeHtml(presentation.tone)} ${available ? '' : 'isUnavailable'}">
                <div class="gearIcon">${getIconMarkup(presentation.icon, 'gearSvgIcon')}</div>
                <div class="gearCardBody">
                    <div class="gearCardTitle"><h3>${escapeHtml(item.name || item.id)}</h3><span>${escapeHtml(levelLabel)}</span></div>
                    <p>${escapeHtml(presentation.description)}</p>
                    ${item.effect ? `<small>${escapeHtml(item.effect)}</small>` : ''}
                    <small class="gearStockLine">Xuất hiện: ${formatChance(item.availabilityChance)} · Còn ${number(item.stock)} lượt mua</small>
                </div>
                <div class="gearActions">
                    <button type="button" data-buy-gear="${escapeHtml(item.id)}" ${disabled ? 'disabled' : ''}>${escapeHtml(buttonText)}</button>
                    ${item.id === 'heavy_water_can' && owned > 0
                        ? `<button type="button" class="secondaryGearAction" data-equip-gear="heavy_water_can">${this.getActiveGear?.() === 'heavy_water_can' ? 'ĐANG CHỌN' : 'CHỌN ĐỂ TƯỚI'}</button>`
                        : ''}
                </div>
            </article>`;
        }).join('');

        const fertilizerAvailable = Boolean(fertilizer.availableThisRotation);
        const fertilizerDisabled = !fertilizer.canBuy;
        const fertilizerButton = !fertilizerAvailable
            ? 'KHÔNG CÓ TRONG ĐỢT'
            : Number(fertilizer.stock || 0) <= 0
                ? 'HẾT LƯỢT MUA'
                : `KÍCH HOẠT · ${number(fertilizer.priceGems || 15)} GEM`;
        const fertilizerCard = `<article class="gearCard gearTone-fertilizer ${fertilizerActive ? 'isActiveBoost' : ''} ${fertilizerAvailable ? '' : 'isUnavailable'}">
            <div class="gearIcon">${getIconMarkup('fertilizer', 'gearSvgIcon')}</div>
            <div class="gearCardBody">
                <div class="gearCardTitle"><h3>${escapeHtml(fertilizer.name || 'Phân Bón Thần Kỳ')}</h3><span>${escapeHtml(fertilizerStatus)}</span></div>
                <p>Tăng cơ hội cây sinh ra đột biến giá trị cao trong thời gian hiệu lực.</p>
                <small>Thời lượng: ${formatDuration(fertilizer.durationMs || 600000)}</small>
                <small class="gearStockLine">Xuất hiện: ${formatChance(fertilizer.availabilityChance)} · Còn ${number(fertilizer.stock)} lượt mua</small>
            </div>
            <div class="gearActions">
                <button type="button" data-buy-fertilizer ${fertilizerDisabled ? 'disabled' : ''}>${escapeHtml(fertilizerButton)}</button>
            </div>
        </article>`;

        return `${this.panelHeading('gear', 'Trang bị nông trại', 'Dụng cụ', `<div class="walletChips"><span>${getIconMarkup('gem')} ${number(gearData.paidGems)}</span></div>`)}
            ${this.refreshBanner(rotation, 'Seed Shop và Gear Shop dùng chung mốc làm mới 5 phút.')}
            <p class="panelNote gearIntro">Gear là vật phẩm hỗ trợ cân nặng, giá trị và tốc độ lớn của cây. Cài đặt đồ họa nằm ở nút Settings góc trái.</p>
            <div class="gearGrid">${gearCards}${fertilizerCard}</div>`;
    }

    async renderBag(signal) {
        const data = await apiClient.getFarmState(signal);
        const seedEntries = Object.entries(data.inventory?.seeds || {}).filter(([, count]) => Number(count || 0) > 0);
        const produceEntries = Object.entries(data.inventory?.produce || {}).flatMap(([cropId, items]) =>
            (Array.isArray(items) ? items : []).map((item, index) => ({ cropId, item, index }))
        );
        const seedSlots = seedEntries.map(([id, count]) => {
            const crop = this.getCropMeta(id);
            const visual = getCropVisual(id);
            const quota = data.plantLimits?.[id] || {};
            return { kind: 'seed', id, count, crop, visual, quota };
        });
        const produceSlots = produceEntries.map(({ cropId, item, index }) => ({
            kind: 'produce', cropId, item, index, crop: this.getCropMeta(cropId), visual: getCropVisual(cropId)
        }));
        const occupied = [...seedSlots, ...produceSlots];
        const limit = 40;
        const emptyCount = Math.max(0, limit - occupied.length);
        const slots = [...occupied.slice(0, limit), ...Array.from({ length: emptyCount }, () => null)];
        const slotHtml = slots.map((slot, index) => {
            if (!slot) return `<div class="inventorySlot isEmpty"><span>${index + 1}</span></div>`;
            if (slot.kind === 'seed') {
                const emoji = slot.crop?.icon || slot.visual.emoji;
                const rarityKey = normalizeRarityKey(slot.crop?.rarityKey || slot.crop?.rarity);
                return `<article class="inventorySlot isSeed rarity-${rarityKey}" title="${escapeHtml(seedDisplayName(slot.crop?.name || slot.id))}">
                    <span class="slotNumber">${index + 1}</span><div class="slotIcon">${portrait(slot.id||slot.cropId)}</div>
                    <strong>x${number(slot.count)}</strong><small>${escapeHtml(slot.crop?.name||slot.id)}</small>
                </article>`;
            }
            const emoji = slot.crop?.icon || slot.visual.emoji;
            const weight = Number(slot.item?.weightKg || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
            return `<article class="inventorySlot isProduce" title="${escapeHtml(slot.crop?.name || slot.cropId)} · ${weight} kg">
                <span class="slotNumber">${index + 1}</span><div class="slotIcon">${portrait(slot.id||slot.cropId)}</div>
                <strong>${weight}kg</strong><small>${number(slot.item?.valueCoins || 0)} XU</small>
            </article>`;
        }).join('');
        const over = Math.max(0, occupied.length - limit);
        return `${this.panelHeading('bag', 'Kho 40 ô', 'Balo nông trại')}
            <div class="inventoryCapacity"><div><strong>${Math.min(occupied.length, limit)}/${limit}</strong><span>ô đã dùng</span></div><div><strong>${seedSlots.length}</strong><span>ô hạt</span></div><div><strong>${produceSlots.length}</strong><span>ô quả</span></div></div>
            <p class="panelNote">Hạt cùng loại cộng dồn trong 1 ô. Mỗi quả đã hái chiếm riêng 1 ô.${over ? ` Balo đang vượt ${over} ô; hãy bán nông sản.` : ''}</p>
            <div class="findBar"><input id="findCrop" type="search" aria-label="Tìm trong kho" placeholder="Tìm trong kho…"><select id="bagKind"><option value="">Tất cả</option><option value="isSeed">Hạt giống</option><option value="isProduce">Nông sản</option></select></div>
            <p hidden class="filterEmpty" role="status">Không có vật phẩm phù hợp.</p><div class="inventoryGrid40">${slotHtml}</div>`;
    }

    async renderWallet(signal) {
        const data = await apiClient.getWallet(signal);
        const wallet = data.wallet || {};
        const policy = data.policy || {};
        return `${this.panelHeading('wallet', 'Tài chính', 'Ví Bloom Garden')}<div class="walletCards">
            <div><span>Xu game</span><strong>${number(wallet.earnedCoins)} ${getIconMarkup('leaf', 'walletIcon')}</strong></div>
            <div><span>Gem</span><strong>${number(wallet.paidGems)} ${getIconMarkup('gem', 'walletIcon')}</strong></div>
            <div><span>VNĐ thưởng</span><strong>${number(wallet.rewardVND)}đ</strong></div>
            <div><span>Ad Ticket</span><strong>${number(wallet.adTickets)}</strong></div>
        </div>
        <div class="financeSections">
            <section class="financeCard">
                <h3>Đổi Xu → VNĐ thưởng</h3>
                <p>Mỗi lượt cần ${number(policy.coinPerExchange)} Xu${policy.exchangeNeedAdTicket ? ` + ${number(policy.adTicketPerExchange)} Ad Ticket` : ''}, nhận khoảng ${number(data.rate?.vndPer001U || 0)}đ.</p>
                <div class="financeActionRow"><input id="exchangeTimes" type="number" inputmode="numeric" min="1" max="${Math.max(1, Number(policy.maxExchangePerRequest || 1))}" value="1" /><button type="button" data-wallet-exchange>ĐỔI NGAY</button></div>
                <small>Đã đổi hôm nay ${number(wallet.exchangeToday)}/${number(policy.maxExchangePerDay)} lượt.</small>
            </section>
            <section class="financeCard">
                <h3>Rút VNĐ thưởng</h3>
                <p>Tối thiểu ${number(policy.minWithdrawVND)}đ · Lv.${number(policy.minWithdrawLevel)} · bội số ${number(policy.withdrawStepVND)}đ.</p>
                <div class="withdrawGrid">
                    <input id="withdrawAmount" type="number" inputmode="numeric" min="${Math.max(1, Number(policy.minWithdrawVND || 1))}" step="${Math.max(1, Number(policy.withdrawStepVND || 1000))}" placeholder="Số tiền muốn rút" />
                    <select id="withdrawMethod"><option value="bank">Ngân hàng</option><option value="momo">MoMo</option><option value="zalopay">ZaloPay</option></select>
                    <input id="withdrawBank" maxlength="60" placeholder="Tên ngân hàng (nếu chọn bank)" />
                    <input id="withdrawAccount" maxlength="40" placeholder="Số tài khoản / số điện thoại" />
                    <input id="withdrawName" maxlength="60" placeholder="Tên người nhận" />
                    <button type="button" data-wallet-withdraw>TẠO LỆNH RÚT</button>
                </div>
            </section>
            <section class="financeCard financeCardWide">
                <h3>Nạp Gem bằng Telegram Stars</h3>
                <div class="starsGrid">Thanh toán đã tắt</div>
            </section>
        </div>`;
    }

    async renderHistory(signal) {
        const data = await apiClient.getWalletHistory(signal);
        const logs = data.transactions || [];
        return `${this.panelHeading('history', 'Hoạt động', 'Lịch sử')}${logs.length ? `<div class="historyList">${logs.slice(0, 30).map((item) => `<div class="historyItem"><div><strong>${escapeHtml(item.type)}</strong><small>${new Date(item.createdAt || Date.now()).toLocaleString('vi-VN')}</small></div><span>${escapeHtml(item.detail?.seedType || item.detail?.itemId || '')}</span></div>`).join('')}</div>` : this.emptyState('Chưa có giao dịch.')}`;
    }

    async renderVIP(signal) {
        const data = await apiClient.getVIP(signal);
        const vip = data.vip || data;
        const tiers = Object.values(data.tiers || {});
        const expiry = vip.active ? new Date(vip.expiresAt).toLocaleString('vi-VN') : '';
        return `${this.panelHeading('vip', 'Quyền lợi', 'VIP Pass', `<div class="walletChips"><span>${getIconMarkup('gem')} ${number(data.paidGems)}</span></div>`)}
            <div class="vipCard"><div class="vipStar">⭐</div><h3>${vip.active ? escapeHtml(vip.name || 'VIP') : 'Thành viên thường'}</h3><p>${vip.active ? `Hoạt động đến ${escapeHtml(expiry)} · +${number(vip.maxEnergyBonus)} năng lượng · hồi ×${Number(vip.regenMultiplier || 1).toFixed(2)}` : 'Chọn gói bên dưới để tăng năng lượng và tốc độ hồi.'}</p></div>
            <div class="vipTierGrid">${tiers.map(tier => `<article><h3>${escapeHtml(tier.name)}</h3><p>${number(tier.durationDays)} ngày · +${number(tier.maxEnergyBonus)} năng lượng · hồi ×${Number(tier.regenMultiplier || 1).toFixed(2)}</p><button type="button" data-vip-buy="${escapeHtml(tier.id)}" ${Number(data.paidGems || 0) < Number(tier.priceGems || 0) ? 'disabled' : ''}>MUA ${number(tier.priceGems)} GEM</button></article>`).join('')}</div>`;
    }

    async renderSell(signal) {
        const data = await apiClient.getSellPreview(signal);
        const summary = data.summary || { rows: [], totalCount: 0, totalWeightKg: 0, totalCoins: 0 };
        if (!summary.rows?.length) return `${this.panelHeading('sell', 'NPC thu mua', 'Nhà Sell')}${this.emptyState('Kho nông sản đang trống. Hái quả rồi mang tới NPC Sell để bán.', 'sell')}`;
        const totalWeight = Number(summary.totalWeightKg || 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return `${this.panelHeading('sell', 'NPC thu mua', 'Nhà Sell', `<div class="walletChips"><span>${getIconMarkup('leaf')} ${number(data.earnedCoins)}</span></div>`)}
            <div class="sellNpcSpeech"><strong>👩‍🌾 NPC Sell</strong><p>Bạn muốn bán nông sản nào? Tôi sẽ cân và báo giá trước khi xác nhận.</p></div>
            <div class="sellSummaryCard"><span>${number(summary.totalCount)} quả</span><span>${totalWeight} kg</span><strong>${number(summary.totalCoins)} Xu</strong></div>
            <div class="sellProduceList">${summary.rows.map(row => `<article class="sellProduceRow"><div class="sellProduceIcon">${escapeHtml(row.icon || '🌱')}</div><div><h3>${escapeHtml(row.name)}</h3><p>${number(row.count)} quả · ${Number(row.weightKg || 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg</p></div><div class="sellProduceValue"><strong>${number(row.coins)} Xu</strong><button type="button" data-sell-crop="${escapeHtml(row.cropId)}" data-label="${escapeHtml(row.name)}" data-count="${number(row.count)}" data-weight="${Number(row.weightKg || 0)}" data-coins="${number(row.coins)}">BÁN</button></div></article>`).join('')}</div>
            <button type="button" class="sellAllButton" data-sell-all data-count="${number(summary.totalCount)}" data-weight="${Number(summary.totalWeightKg || 0)}" data-coins="${number(summary.totalCoins)}">BÁN TẤT CẢ · ${number(summary.totalCoins)} XU</button>`;
    }

    async renderTasks(signal) {
        const data = await apiClient.getTasks(signal);
        const tasks = data.tasks || [];
        return `${this.panelHeading('tasks', 'Việc hôm nay', 'Nhiệm vụ', `<div class="walletChips"><span>${getIconMarkup('leaf')} ${number(data.earnedCoins)}</span></div>`)}${tasks.length ? `<div class="taskList">${tasks.map((task) => {
            const done = Number(task.now || 0) >= Number(task.need || 1);
            const label = task.claimed ? 'ĐÃ NHẬN' : done ? 'NHẬN THƯỞNG' : `${number(task.now)}/${number(task.need)}`;
            return `<div class="taskItem"><div><strong>${escapeHtml(task.text || task.name || task.title || 'Nhiệm vụ')}</strong><p>Thưởng ${number(task.reward || 0)} xu</p><progress value="${Number(task.now)||0}" max="${Math.max(1,Number(task.need)||1)}"></progress></div><button type="button" data-task-claim="${escapeHtml(task.id)}" ${task.claimed || !done ? 'disabled' : ''}>${label}</button></div>`;
        }).join('')}</div>` : this.emptyState('Chưa có nhiệm vụ mới.')}`;
    }

    renderSettings() {
        const state = this.getSettingsState?.() || window.game?.getSettingsState?.() || {
            qualityMode: window.game?.renderer?.qualityMode || 'auto',
            environmentEffects: true
        };
        const currentQuality = state.qualityMode || 'auto';
        const effectsEnabled = state.environmentEffects !== false;
        return `${this.panelHeading('settings', 'Tùy chỉnh', 'Cài đặt')}
            <div class="measure">${performanceLine()}</div>
            ${window.game.gameLoop.stats.frames?'<button type="button" id="savePerf">↓ FPS · JSON</button>':''}<div class="settingsList">
                <label class="settingsRow"><div class="settingsInfo"><strong>Giảm tải cây ở xa</strong><p>${window.game.farCrops.count} cây đang dùng hình 2D · Tắt để so sánh 3D</p></div><input type="checkbox" id="farCrops" ${window.game.farCrops.active?'checked':''}></label>
                <label class="settingsRow"><strong>Giới hạn FPS</strong><select id="fpsLimit">${[0,30,60,120].map(v=>'<option value="'+v+'" '+(window.game.gameLoop.limit===v?'selected':'')+'>'+(v||'Theo màn hình')+'</option>').join('')}</select></label>
                <label class="settingsRow">
                    <div class="settingsInfo">
                        <strong>Đồ họa & hiệu năng</strong>
                        <p>Máy yếu nên chọn Mượt nhất hoặc Tự động.</p>
                    </div>
                    <select id="qualitySelect" data-setting="quality">
                        <option value="low" ${currentQuality === 'low' ? 'selected' : ''}>Mượt nhất (tăng FPS)</option>
                        <option value="medium" ${currentQuality === 'medium' ? 'selected' : ''}>Cân bằng</option>
                        <option value="high" ${currentQuality === 'high' ? 'selected' : ''}>Đẹp</option>
                        <option value="ultra" ${currentQuality === 'ultra' ? 'selected' : ''}>Ultra 4K</option>
                        <option value="auto"  ${currentQuality === 'auto' ? 'selected' : ''}>Tự động</option>
                    </select>
                </label>
                <div class="settingsDivider"></div>
                <label class="settingsRow settingsToggleRow" for="environmentEffectsToggle">
                    <div class="settingsInfo">
                        <strong>Hiệu ứng môi trường</strong>
                        <p>Gió, mặt nước và ánh sáng động. Tắt để giảm lag.</p>
                    </div>
                    <span class="settingsSwitch">
                        <input id="environmentEffectsToggle" type="checkbox" ${effectsEnabled ? 'checked' : ''} />
                        <span class="settingsSwitchTrack" aria-hidden="true"></span>
                    </span>
                </label>
                <p class="panelNote">Phím P lưu ảnh PNG không kèm HUD. Thêm <code>?debugPerf=1</code> vào cuối địa chỉ để xem FPS và DPR.</p>
                <div class="settingsDivider"></div>
                <div class="settingsRow acodeRow">
                    <div class="settingsInfo"><strong>Nhập Acode</strong><p>Code quà chỉ được dùng một lần trên mỗi tài khoản.</p></div>
                    <div class="acodeAction"><input id="acodeInput" maxlength="64" autocomplete="off" placeholder="BLOOM-..." /><button type="button" data-acode-redeem>NHẬN QUÀ</button></div>
                </div>
            </div>`;
    }

    dispose() {
        this.clearShopCountdown();
        this.requestSequence += 1;
        this.requestController?.abort();
        this.content?.removeEventListener('click', this.boundContentClick);
        this.content?.removeEventListener('change', this.boundContentChange);
    }
}