export class DebugPerf {
    constructor(renderer) {
        this.renderer = renderer;
        this.enabled = new URLSearchParams(window.location.search).get('debugPerf') === '1';
        this.next=0;
        if (this.enabled) {
            this.createUI();
        }
    }

    createUI() {
        this.panel = document.createElement('div');
        this.panel.id = 'debugPerfPanel';
        this.panel.style.cssText = `
            position: fixed;
            top: 10px;
            right: 10px;
            background: rgba(0, 0, 0, 0.8);
            color: #0f0;
            font-family: monospace;
            font-size: 12px;
            padding: 10px;
            border-radius: 4px;
            z-index: 1000;
            pointer-events: none;
            line-height: 1.6;
        `;
        document.body.appendChild(this.panel);
    }

    update(s,now) {
        if (!this.enabled || now<this.next) return;
        this.next=now+250;
        const r=this.renderer.instance.info;
        this.panel.style.whiteSpace='pre-line';
        this.panel.textContent=[
            s.frames ? s.width+' × '+s.height+' · '+s.fps+' FPS · p95 '+s.p95+' ms' : 'Sampling…',
            'Update / submit p95 (ms) '+(s.updateP95??'—')+' / '+(s.renderSubmitP95??'—'),
            'GPU median (ms) '+(s.gpuMedianMs??'—'),
            r.render.calls+' calls · '+r.render.triangles+' triangles',
            r.memory.geometries+' geometries · '+r.memory.textures+' textures'
        ].join('\n');
    }
}
