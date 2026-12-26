const local=(file,type,extra={})=>({
 url:'/assets/may/'+file,type,version:'8.1.0-a1',source:'BloomGarden / scripts/'+(type==='model'?'bake-may.mjs':'bake-maps.cjs'),
 license:'Original project asset — no third-party artwork',...extra
});
export const catalog={
 sprout:local('sprout.glb','model'),may:local('may.glb','model'),distant:local('may-far.glb','model'),
 grain:local('grain.png','texture'),surface:local('surface.webp','texture'),
 flowers:local('sprays.webp','atlas',{srgb:true,cols:2,rows:1}),
 crops:{url:'/assets/foliage.png',type:'atlas',cols:8,rows:4,version:'7-rc2',srgb:true,
 source:'BloomGarden V7 RC2 / CropModelBuilder',license:'Inherited project asset'}
};
