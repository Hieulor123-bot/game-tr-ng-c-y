// Optional offline authoring dependency: sharp. Assets are bundled for players.
const sharp=require('sharp');
const dir='client/public/assets/may/';
const {sin,cos,PI,hypot,exp}=Math;
async function map(file,w,h,paint){
 const a=Buffer.alloc(w*h*4);
 for(let i=0;i<w*h;i++){
  const rgba=paint((i%w+.5)/w,(Math.floor(i/w)+.5)/h);
  a.set(rgba.map(k=>Math.max(0,Math.min(255,Math.round(k)))),4*i)
 }
 const img=sharp(a,{raw:{width:w,height:h,channels:4}});
 await (file.endsWith('png')?img.png():img.webp({lossless:true})).toFile(dir+file);
}
const bump=(x,y)=>sin(6.283*x*4+sin(6.283*y*3))*.58+.31*sin(6.283*(15*x+4*y))+.12*cos(6.283*(23*y-8*x));
map('grain.png',128,128,(x,y)=>[128+48*(bump(x+.01,y)-bump(x-.01,y)),128+48*(bump(x,y+.01)-bump(x,y-.01)),254,255]);
map('surface.webp',128,128,(x,y)=>[216+34*bump(x,y),222-26*bump(x,y),0,255]);
// Two hand-defined botanical silhouettes in a cut-out atlas.
map('sprays.webp',512,256,(u,y)=>{
 let x=(u*2%1)-.5,p=[0,0,0,0],kind=u>.5;
 for(let j=-3;j<=3;j++){
  const height=.52+.34*cos(j*2.31)**2,t=(1-y)/height;
  if(t<0||t>1)continue;
  const d=x-j*.046-j*.086*t*t;
  if(Math.abs(d)<.009+.043*sin(t*PI))p=[42+110*t+10*j,111+88*t,54+7*j,255];
 }
 for(let j=-1;j<2;j++){
  let dx=x-.273*j,dy=y-.17-.19*j*j;
  let a=Math.atan2(dy,dx),r=hypot(dx,dy);
  if(r<.083+.025*cos(a*5+.7*j))p=kind?[255,128+r*620,155+300*r,255]:[255,192+430*r,60+1250*r,255];
  if(r<.034)p=[255,132,19,255]
 }
 return p
});
