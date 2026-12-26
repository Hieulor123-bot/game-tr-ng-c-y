import * as T from 'three';

// One world-space field, sampled by vertices. Uniform changes do not recompile materials.
export class Wind {
 constructor(){
  this.time={value:0};this.direction={value:new T.Vector2(.91,.42).normalize()};
  this.force={value:.48};this.strength=.48;
 }
 set(x,z,strength=.48){
  if(Number.isFinite(x)&&Number.isFinite(z)&&x*x+z*z>1e-6)this.direction.value.set(x,z).normalize();
  if(Number.isFinite(strength))this.strength=T.MathUtils.clamp(strength,0,1);
 }
 update(t,weather,enabled){
  const dt=Math.max(0,Math.min(t-this.time.value,.25));this.time.value=t;
  const target=this.strength*(weather==='storm'?3.3:weather==='rain'?1.65:1);
  this.force.value=enabled?T.MathUtils.lerp(this.force.value,target,1-Math.exp(-dt*3)):0;
 }
 bind(mat,kind){
  const response={
   grass:'vec2(smoothstep(0.,1.,position.y)*.36, .23)',
   flower:'vec2(smoothstep(0.,1.,position.y)*.24, .1)',
   bark:'vec2(.032*clamp(position.y+.5,0.,1.),0.)',
   pine:'vec2(.14+.06*position.y,.1)',
   leaf:'vec2(.13+.04*position.y,.34)',
   fruit:'vec2(.115,.02)', bush:'vec2(.063*max(0.,1.+position.y),.23)',
   crop:'vec2(flex.x, flex.y)'
  }[kind];
  mat.customProgramCacheKey=()=> 'bloom-wind-82-'+kind;
  mat.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{breezeT:this.time,breezeDir:this.direction,breezeForce:this.force});
   shader.vertexShader=`uniform float breezeT,breezeForce;
    uniform vec2 breezeDir;
    ${kind==='crop'?'attribute vec2 flex;':''}
    `+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 base=instanceMatrix[3].xyz;
    vec2 response=${response};
    float w=dot(base.xz,breezeDir);
    float wave=sin(.53*w-2.3*breezeT+sin(.32*base.z+.41*breezeT));
    float gust=.62+.32*sin(.21*w-breezeT)+.21*wave;
    float sway=breezeForce*response.x*(gust+.38*wave+response.y*sin(4.6*breezeT+base.x+position.y*2.));
    vec3 direction=vec3(breezeDir.x,0.,breezeDir.y);
    vec3 axisX=instanceMatrix[0].xyz,axisZ=instanceMatrix[2].xyz;
    transformed.x+=sway*dot(direction,axisX)/max(.0001,dot(axisX,axisX));
    transformed.z+=sway*dot(direction,axisZ)/max(.0001,dot(axisZ,axisZ));
   `);
  };
  return mat
 }
}
