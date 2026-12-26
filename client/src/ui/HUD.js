const formatNumber = (value) => Number(value || 0).toLocaleString('vi-VN');

export class HUD {
    constructor() {
        this.pulseTimers = new WeakMap();
        this.els = {
            coins: document.getElementById('coins'),
            gems: document.getElementById('gems'),
            vnd: document.getElementById('vnd'),
            energy: document.getElementById('energy'),
            level: document.getElementById('level'),
            xpLabel: document.getElementById('xpLabel'),
            xpFill: document.getElementById('xpFill'),
            worldClock: document.getElementById('worldClock'),
            worldClockIcon: document.querySelector('#worldClock .worldClockIcon'),
            worldClockLabel: document.querySelector('#worldClock .worldClockLabel')
        };
    }

    updateWorldTime(state = {}) {
        const clock = this.els.worldClock;
        if (!clock) return;

        const night = Boolean(state.isNight);
        const bloodMoon = Boolean(state.bloodMoon);
        const icon = bloodMoon ? '🔴' : (night ? '🌙' : '☀️');
        const label = bloodMoon
            ? 'Trăng máu'
            : (night ? (state.moonPhase?.name || 'Ban đêm') : 'Ban ngày');

        if(this.lastClock===icon+label)return;this.lastClock=icon+label;
        clock.classList.toggle('night', night && !bloodMoon);
        clock.classList.toggle('bloodMoon', bloodMoon);
        if (this.els.worldClockIcon) this.els.worldClockIcon.textContent = icon;
        if (this.els.worldClockLabel) this.els.worldClockLabel.textContent = label;
    }

    setValue(element, value, { pulse = true } = {}) {
        if (!element) return;
        const next = String(value);
        if (element.textContent === next) return;
        element.textContent = next;

        if (!pulse) return;
        const chip = element.closest?.('.statChip');
        if (!chip) return;
        chip.classList.remove('statPulse');
        chip.classList.add('statPulse');
        const previous = this.pulseTimers.get(chip);
        if (previous) clearTimeout(previous);
        this.pulseTimers.set(chip, setTimeout(() => {
            chip.classList.remove('statPulse');
            this.pulseTimers.delete(chip);
        }, 220));
    }

    update(stats = {}) {
        const level = Number(stats.level || 0);
        const xp = Number(stats.xp || 0);
        const maxXp = Math.max(1, Number(stats.maxXp || 100));
        this.setValue(this.els.coins, formatNumber(stats.coins));
        this.setValue(this.els.gems, formatNumber(stats.gems));
        this.setValue(this.els.vnd, formatNumber(stats.vnd));
        this.setValue(this.els.energy, `${formatNumber(stats.energy)}/${formatNumber(stats.maxEnergy || 150)}`);
        this.setValue(this.els.level, formatNumber(level));
        this.setValue(this.els.xpLabel, `Lv.${level} · ${formatNumber(xp)}/${formatNumber(maxXp)} XP`, { pulse: false });
        const fill="scaleX(" + Math.min(1, Math.max(0, xp / maxXp)) + ")"; if(this.els.xpFill&&this.fill!==fill){this.fill=fill;this.els.xpFill.style.transform=fill;}
    }
}
