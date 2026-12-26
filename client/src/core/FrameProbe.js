// One query at most, never wait for the GPU. Only enabled with ?debugPerf=1.
export class GpuTimer {
    constructor(gl) {
        this.gl=gl;
        this.ext=gl?.createQuery && gl.getExtension('EXT_disjoint_timer_query_webgl2');
        this.frames=0;
    }
    discard() {
        if (this.query) this.gl.deleteQuery(this.query);
        this.query=null;
    }
    begin(values) {
        const g=this.gl,e=this.ext;
        if (!e || g.isContextLost()) return false;
        if (this.query) {
            const ready=g.getQueryParameter(this.query,g.QUERY_RESULT_AVAILABLE);
            if (g.getParameter(e.GPU_DISJOINT_EXT)) {
                values.length=0;
                this.discard();
            } else if (ready) {
                const ns=g.getQueryParameter(this.query,g.QUERY_RESULT);
                if(Number.isFinite(ns)) values.push(ns/1e6);
                this.discard();
            }
        }
        if(this.query || this.frames++%10 || g.getQuery(e.TIME_ELAPSED_EXT,g.CURRENT_QUERY)) return false;
        this.query=g.createQuery();
        if(!this.query) return false;
        g.beginQuery(e.TIME_ELAPSED_EXT,this.query);
        return true;
    }
    end() {this.gl.endQuery(this.ext.TIME_ELAPSED_EXT)}
}
function percentile(a,n) {
    return a.length ? +a[Math.ceil(n*a.length)-1].toFixed(3) : null;
}
export class FrameProbe {
    constructor(game) {
        this.game=game;
        this.timer=new GpuTimer(game.debugPerf ? game.renderer.instance.getContext() : null);
        this.reset();
    }
    reset() {
        this.frames=[];this.updates=[];this.renders=[];this.gpu=[];
        this.timer.discard();
        this.width=this.height=0;
    }
    sample(ms,update,render) {
        const r=this.game.renderer.instance,gl=r.getContext(),info=r.info;
        const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
        if(w!==this.width || h!==this.height){
            this.reset();this.width=w;this.height=h;
            return null;
        }
        this.frames.push(ms);this.updates.push(update);this.renders.push(render);
        if (this.frames.length<90) return null;
        for(const a of [this.frames,this.updates,this.renders,this.gpu])a.sort((x,y)=>x-y);
        const mean=this.frames.reduce((x,y)=>x+y,0)/this.frames.length;
        const result={
            at:new Date().toISOString(),frames:this.frames.length,width:w,height:h,
            quality:this.game.renderer.qualityMode,software:this.game.renderer.softwareRenderer,
            limit:this.game.gameLoop.limit,far:this.game.farCrops.count,
            fps:Math.round(1000/mean),ms:+mean.toFixed(3),
            p50:percentile(this.frames,.5),p95:percentile(this.frames,.95),p99:percentile(this.frames,.99),
            updateP95:percentile(this.updates,.95),renderSubmitP95:percentile(this.renders,.95),
            gpuMedianMs:percentile(this.gpu,.5),gpuSamples:this.gpu.length,
            calls:info.render.calls,triangles:info.render.triangles,programs:info.programs?.length,
            textures:info.memory.textures,geometries:info.memory.geometries,
            heap:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null
        };
        this.frames.length=this.updates.length=this.renders.length=this.gpu.length=0;
        return result;
    }
}
