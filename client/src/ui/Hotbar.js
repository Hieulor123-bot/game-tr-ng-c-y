import { getIconMarkup, portrait } from './IconSet.js';
import { getCropVisual } from '../data/cropVisuals.js';

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[char]));
}

function normalizeCount(value) {
    const count = Number(value || 0);
    return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
}

function formatSeedName(item, visual) {
    const raw = String(item?.name || visual?.shortName || item?.seedId || 'Seed').trim();
    const base = raw.replace(/^(hạt giống\s+)/i, '').replace(/\s+seed$/i, '').trim();
    return base || 'Hạt';
}

export class Hotbar {
    constructor() {
        this.hotbar = document.getElementById('itemHotbar');
        this.selectedIndex = -1;
        this.baseSlots = 8;
        this.fixedToolSlot = {
            id: 'shovel',
            name: 'Sẻng',
            icon: getIconMarkup('shovel', 'itemSvgIcon'),
            type: 'tool',
            locked: true,
            count: null
        };
        // Array indexes 0–7 are item slots; the final slot is always the shovel and is selected with key 0.
        this.items = new Array(this.baseSlots).fill(null).concat(this.fixedToolSlot);
        this.boundKeyDown = (event) => this.onKeyDown(event);
        this.render();
        document.addEventListener('keydown', this.boundKeyDown);
    }

    getSlotLabel(index) {
        return index === this.items.length - 1 ? '0' : String(index + 1);
    }

    render() {
        if (!this.hotbar) return;
        this.signatures ??= [];
        this.items.forEach((item, index) => {
            const previous=this.hotbar.children[index];
            const signature=JSON.stringify([item?.id,item?.count,item?.name,this.selectedIndex===index]);
            if(previous&&this.signatures[index]===signature)return;
            this.signatures[index]=signature;
            const button=previous||document.createElement('button');
            button.setAttribute('aria-pressed',String(this.selectedIndex===index));
            delete button.dataset.seedId;
            button.type = 'button';

            let className = 'hotbarSlot';
            if (this.selectedIndex === index) className += ' selected';
            if (item?.locked) className += ' toolSlot';
            if (item?.type === 'seed') className += ' seedSlot';
            if (!item) className += ' empty';
            button.className = className;

            button.dataset.slot = String(index);
            if (item?.seedId) button.dataset.seedId = item.seedId;

            if (item?.type === 'seed') {
                const visual = getCropVisual(item.seedId);
                button.style.setProperty('--seed-color', visual.color);
                button.style.setProperty('--seed-accent', visual.accent);
                const seedName = formatSeedName(item, visual);
                button.title = `Hạt giống ${seedName} · ${normalizeCount(item.count)} hạt`;
                button.setAttribute('aria-label', `Hạt giống ${seedName}, số lượng ${normalizeCount(item.count)}`);
            } else if (item?.type === 'tool') {
                button.title = item.name || 'Sẻng';
                button.setAttribute('aria-label', item.name || 'Sẻng');
            } else {
                button.title = `Ô trống ${this.getSlotLabel(index)}`;
                button.setAttribute('aria-label', `Ô trống ${this.getSlotLabel(index)}`);
            }

            // Only refresh the affected slot.
            let innerHTML = `<span class="slotKey">${this.getSlotLabel(index)}</span>`;

            if (item?.type === 'seed') {
                const visual = getCropVisual(item.seedId);
                const seedName = formatSeedName(item, visual);
                const count = normalizeCount(item.count);

                // Accessible name is also on the button.
                innerHTML += `<span class="seedItemName">${escapeHtml(seedName)}</span>`;
                // Plant image in center
                innerHTML += `<span class="seedItemImage">${portrait(item.seedId)}</span>`;
                // Count badge at corner
                if (count > 0) {
                    innerHTML += `<span class="itemCount">${count}</span>`;
                }
            } else if (item?.type === 'tool') {
                innerHTML += `<span class="itemIcon">${item.icon}</span>`;
                innerHTML += `<span class="itemName">${escapeHtml(item.name || '')}</span>`;
            }

            button.innerHTML = innerHTML;
            if(!previous)button.addEventListener('click', () => this.select(index));
            if(!previous)this.hotbar.appendChild(button);
        });
    }

    emitChange() {
        window.dispatchEvent(new CustomEvent('bloom-hotbar-change', {
            detail: { index: this.selectedIndex, item: this.items[this.selectedIndex] || null }
        }));
    }

    select(index) {
        if (document.documentElement?.classList.contains("panel-open")) return;
        if (index < 0 || index >= this.items.length) return;
        if (!this.items[index]) {
            this.selectedIndex = -1;
            this.render();
            this.emitChange();
            return;
        }
        this.selectedIndex = this.selectedIndex === index ? -1 : index;
        this.render();
        this.emitChange();
    }

    setSeedInventory(seedInventory = {}, cropCatalog = []) {
        const selectedItem = this.items[this.selectedIndex] || null;
        const selectedKey = selectedItem?.type === 'seed'
            ? `seed:${selectedItem.seedId}`
            : selectedItem?.type === 'tool'
                ? `tool:${selectedItem.id}`
                : '';

        const catalog = Array.isArray(cropCatalog) ? cropCatalog : [];
        const catalogMap = new Map(catalog.map((crop) => [String(crop.id), crop]));
        const order = new Map(catalog.map((crop, index) => [String(crop.id), index]));
        const seeds = Object.entries(seedInventory || {})
            .map(([seedId, rawCount]) => ({ seedId: String(seedId), count: normalizeCount(rawCount) }))
            .filter((item) => item.count > 0)
            .sort((a, b) => (order.get(a.seedId) ?? 999) - (order.get(b.seedId) ?? 999) || a.seedId.localeCompare(b.seedId))
            .slice(0, this.baseSlots)
            .map(({ seedId, count }) => {
                const crop = catalogMap.get(seedId) || { id: seedId, name: seedId };
                const visual = getCropVisual(seedId);
                return {
                    id: `seed-${seedId}`,
                    seedId,
                    type: 'seed',
                    name: crop.name || seedId,
                    count,
                    crop,
                    icon: visual.emoji
                };
            });

        // Keep eight dynamic item slots, then append the fixed shovel slot.
        this.items = Array.from({ length: this.baseSlots }, (_, index) => seeds[index] || null).concat(this.fixedToolSlot);
        this.selectedIndex = this.items.findIndex((item) => {
            if (!item || !selectedKey) return false;
            return item.type === 'seed' ? `seed:${item.seedId}` === selectedKey : `tool:${item.id}` === selectedKey;
        });
        this.render();
        this.emitChange();
    }

    getSelectedItem() {
        return this.items[this.selectedIndex] || null;
    }

    onKeyDown(event) {
        const tag = event.target?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        if (event.key === '0') {
            this.select(this.items.length - 1);
            return;
        }
        const slot = Number(event.key) - 1;
        if (slot >= 0 && slot < this.baseSlots) this.select(slot);
    }

    dispose() {
        document.removeEventListener('keydown', this.boundKeyDown);
    }
}
