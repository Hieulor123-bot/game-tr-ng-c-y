import {FrameProbe} from './FrameProbe.js';
export class GameLoop {
    constructor(game) {
        this.game = game;
        this.running = false;
        this.paused = document.hidden;
        this.lastTime = performance.now();
        this.frameId = 0;
        this.panelFrameRendered = false;
        this.probe = new FrameProbe(game);
        this.stats = {};
        this.setLimit(this.readLimit());
        this.boundLoop = (time) => this.loop(time);
        this.boundVisibility = () => this.onVisibilityChange();
        document.addEventListener('visibilitychange', this.boundVisibility);
    }

    readLimit(){try{return Number(localStorage.bloomFPS)||0}catch{return 0}}
    setLimit(fps){
        this.limit=[30,60,120].includes(Number(fps))?Number(fps):0;
        this.next=0;this.resetStats();
        try{localStorage.bloomFPS=String(this.limit)}catch{}
    }
    resetStats() {
        this.stats={};
        this.probe.reset();
    }

    start() {
        if (this.running) return;
        this.running = true;
        this.lastTime = performance.now();
        this.frameId = requestAnimationFrame(this.boundLoop);
    }

    stop() {
        this.running = false;
        if (this.frameId) cancelAnimationFrame(this.frameId);
        this.frameId = 0;
    }

    onVisibilityChange() {
        this.paused = document.hidden;
        this.probe.reset();
        this.next=0;
        this.panelFrameRendered = false;
        this.lastTime = performance.now();
    }

    loop(now) {
        if (!this.running) return;
        if(this.limit){
            if(now+.6<this.next){this.frameId=requestAnimationFrame(this.boundLoop);return}
            const interval=1000/this.limit;
            this.next=(now-this.next>interval?now:this.next)+interval;
        }
        this.realDelta = Math.max(0,(now-this.lastTime)/1000);
        const deltaTime = Math.min(Math.max((now - this.lastTime) / 1000, 0), 0.05);
        this.lastTime = now;

        if (!this.paused) {
            if (this.game?.panelOpen) {
                // DOM panels do not need a continuously changing WebGL backdrop.
                // Render a single stable frame, then suspend gameplay and GPU work.
                if (!this.panelFrameRendered) {
                    this.probe.reset();
                    this.game.render();
                    this.panelFrameRendered = true;
                }
            } else {
                const probe=this.probe;
                const start=performance.now();
                this.game.update(deltaTime);
                const updated=performance.now();
                const timed=probe.timer.begin(probe.gpu);
                const submit=performance.now();
                try {this.game.render()} finally {if(timed)probe.timer.end()}
                if (this.realDelta>0) {
                    const stats=probe.sample(this.realDelta*1000,updated-start,performance.now()-submit);
                    if(stats)this.stats=stats;
                }
                this.panelFrameRendered=false;
                this.game.debugPerf?.update(this.stats,now);

            }
        }
        this.frameId = requestAnimationFrame(this.boundLoop);
    }

    dispose() {
        this.stop();
        this.probe.reset();
        document.removeEventListener('visibilitychange', this.boundVisibility);
    }
}
