export class UIManager {
    constructor(panelManager) {
        this.panelManager = panelManager;
        this.boundClick = (event) => this.onClick(event);
        this.boundKeyDown = (event) => this.onKeyDown(event);
        this.boundPanelState = (event) => this.onPanelState(event);
        document.addEventListener('click', this.boundClick);
        document.addEventListener('keydown', this.boundKeyDown);
        window.addEventListener('bloom-panel-state', this.boundPanelState);
        this.setActiveNavigation('garden');
    }

    onClick(event) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const button = target.closest('[data-action]');
        if (!button) return;
        const action = button.dataset.action;
        event.preventDefault();
        event.stopPropagation();
        this.handleAction(action);
    }

    onKeyDown(event) {
        if (event.key === 'Escape') this.panelManager.close();
    }

    onPanelState(event) {
        const { open, type } = event.detail || {};
        this.setActiveNavigation(open ? type : 'garden');
    }

    setActiveNavigation(type) {
        const actionByType = {
            garden: 'focusGarden', decor:'openDecor',
            shop: 'openSeeds',
            gear: 'openGear',
            orchard:'openOrchard', bag: 'openBag',
            tasks: 'openTasks',
            history: 'openHistory',
            settings: 'openSettings',
            wallet: 'openWallet',
            vip: 'openVIP'
        };
        const activeAction = actionByType[type] || '';
        document.querySelectorAll('[data-action]').forEach((button) => {
            const active = Boolean(activeAction) && button.dataset.action === activeAction;
            button.classList.toggle('isActive', active);
            if (active) button.setAttribute('aria-current', 'page');
            else button.removeAttribute('aria-current');
        });
    }

    handleAction(action) {
        const game = window.game;
        const map = {
            openDecor:'decor',openOrchard:'orchard', openBag: 'bag',
            openGear: 'gear',
            openWallet: 'wallet',
            openVIP: 'vip',
            openHistory: 'history',
            openTasks: 'tasks',
            openSettings: 'settings'
        };

        if (action === 'closePanel') return this.panelManager.close();
        if (action === 'interactNPC') return game?.interactCurrent?.();

        if (action === 'openSeeds') {
            this.panelManager.openPanel('shop');
            return;
        }

        if (action === 'focusGarden') {
            this.panelManager.close();
            this.setActiveNavigation('garden');
            game?.teleportPlayerTo?.('garden');
            return;
        }

        if (map[action]) this.panelManager.openPanel(map[action]);
    }

    dispose() {
        document.removeEventListener('click', this.boundClick);
        document.removeEventListener('keydown', this.boundKeyDown);
        window.removeEventListener('bloom-panel-state', this.boundPanelState);
    }
}
