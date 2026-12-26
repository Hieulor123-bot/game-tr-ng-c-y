const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bloom-seven-')),file=path.join(dir,'db.json');
Object.assign(process.env,{DEV_AUTH:'true',LOCAL_FARM:'1',NODE_ENV:'test',DB_PATH:file,BOT_TOKEN:'',DISABLE_TELEGRAM_BOT:'true',JWT_SECRET:crypto.randomUUID(),ADMIN_KEY:crypto.randomUUID(),API_RATE_LIMIT_PER_MINUTE:'5000'});
const db=require('../server/systems/db'),app=require('../server/index').createApp();
const srv=app.listen(0,'127.0.0.1',async()=>{
 let token,root='http://127.0.0.1:'+srv.address().port;
 async function api(route,body,status=200,admin=false){
  const r=await fetch(root+'/api/'+route,{method:body?'POST':'GET',headers:{'content-type':'application/json',authorization:'Bearer '+token,...(admin?{'x-admin-key':process.env.ADMIN_KEY}:{})},body:body?JSON.stringify({action_id:crypto.randomUUID(),...body}):undefined});
  const data=await r.json();assert.equal(r.status,status,route+' '+(body?.op||'')+' '+data.error);return data;
 }
 const op=(op,extra={},status)=>api('orchard',{op,...extra},status);
 function change(fn){const d=db.readDB();fn(d.users.dev_user);db.writeDB(d)}
 try{
  const html=await (await fetch(root)).text();assert(html.includes('local-farm')&&!html.includes('tgLoginV124')&&!html.includes('https://telegram.org'));
  await api('orchard',null,401);
  token=(await api('auth',{})).token;
  await api('admin/metrics',null,403);await api('stars/create-invoice',{packId:'gems_100'},403);
  console.log('PASS local entry, auth, admin separation, blocked checkout');
  const a=await api('orchard');assert.equal(a.garden.length,64);
  await op('style',{style:'3'},409);
  const id=crypto.randomUUID();
  await Promise.all(Array.from({length:16},async()=>{const r=await fetch(root+'/api/orchard',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({op:'coop',action_id:id})});assert([200,409].includes(r.status))}));
  const b=await api('orchard');assert.equal(b.earnedCoins,a.earnedCoins-120);
  await op('collect',{now:Date.now()+999999},409);
  console.log('PASS concurrent coop, locked skin, clock authority');
  await op('soil');await api('farm/plant',{plotId:'plot_1',seedType:'carrot'});
  const c=await op('water');assert.equal(c.garden[0].growMs,51840);assert(c.garden[0].wateredAt);
  await op('water',{},409);await op('reap',{},409);
  change(u=>{u.garden[0].plantedAt-=90000;u.orchard.nextEgg-=400000});
  const d=await op('reap');assert.equal(d.count,1);await op('collect');
  await op('cook',{fruitId:'forged'},409);await op('cook',{fruitId:d.first.id});
  await op('deliver',{price:d.price},409);
  change(u=>{u.orchard.box.ready-=90000});
  await op('deliver',{price:999999},409);
  const e=await op('deliver',{price:d.price});assert.equal(e.earnedCoins,d.earnedCoins+d.first.valueCoins+d.price);
  await op('deliver',{price:d.price},409);
  console.log('PASS soil, plant, water, harvest, eggs, kitchen, price validation, delivery');
  const style=await op('style',{style:'mint'});assert.equal(style.earnedCoins,e.earnedCoins-80);
  token=(await api('auth',{})).token;
  assert.equal((await api('orchard')).orchard.style,'mint');
  assert.equal((await api('admin/metrics',null,200,true)).daily,1);
  console.log('PASS persistent trim and aggregated journal analytics');
  change(u=>{for(const p of u.garden)Object.assign(p,{seedType:'carrot',plantedAt:Date.now()-100000,status:'growing',growMs:60000,fruits:[]})});
  const start=performance.now(),bulk=await op('reap');
  assert.equal(bulk.count,38);assert.equal(bulk.garden.filter(p=>p.status==='fruit_ready').length,26);
  console.log('PASS 64 ready plots, 38 harvested, 26 retained, elapsed ms',Math.round(performance.now()-start));
  const actual=fs.readFileSync(file,'utf8');
  for(const bad of ['', '{}','null','{"users":[]}',null]){
   fs.writeFileSync(file+'.bak',actual);
   if(bad===null)fs.unlinkSync(file);else fs.writeFileSync(file,bad);
   assert.equal(db.readDB().users.dev_user.orchard.style,'mint');
  }
  assert(fs.readdirSync(file+'.daily').length);
  console.log('PASS empty, malformed shape, missing DB recovery and snapshot');
  fs.writeFileSync(file,'{}');fs.writeFileSync(file+'.bak','{}');assert.throws(db.readDB);
  console.log('PASS fail closed when both copies invalid');
 }catch(e){console.error(e);process.exitCode=1}finally{srv.close();fs.rmSync(dir,{recursive:true,force:true})}
});
