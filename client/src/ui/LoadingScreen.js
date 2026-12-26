export class LoadingScreen {
    constructor() {
        this.element = document.getElementById('loadingScreen');
        this.fill = document.getElementById('loadingFill');
        this.text = document.getElementById('loadingText');
    }

    update(text, percent) {
        if (this.text) this.text.textContent = text;
        if (this.fill) this.fill.style.transform = "scaleX(" + Math.max(0, Math.min(1, Number(percent) / 100 || 0)) + ")";
    }

    hide() {
        if (!this.element) return;
        this.element.classList.add('isLeaving');
        window.setTimeout(() => this.element.classList.add('hidden'), 220);
    }

    showError(message, retry) {
        if (!this.element) return;
        this.element.classList.remove('hidden', 'isLeaving');
        const card = this.element.querySelector('.loadingCard');
        if (!card) return;
        card.replaceChildren();
        const logo = document.createElement('div');
        logo.className = 'loadingLogo';
        logo.textContent = '🌱';
        const title = document.createElement('h1');
        title.textContent = 'Chưa vào được vườn';
        const detail = document.createElement('p');
        detail.textContent = String(message);
        const button = document.createElement('button');
        button.id = 'loadingRetry';
        button.type = 'button';
        button.textContent = 'Thử lại';
        button.addEventListener('click', retry, { once: true });
        card.append(logo, title, detail, button);
    }
}
