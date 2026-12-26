const {spawn}=require('node:child_process'),assert=require('node:assert/strict');
const base='http://127.0.0.1:9261';
const child=spawn(process.execPath,['scripts/local.js'],{stdio:['ignore','pipe','inherit']});
child.on('exit',code=>{if(code)process.exitCode=code});
child.stdout.once('data',async()=>{
 try{
  const html=await(await fetch(base)).text();
  assert(html.includes('local-farm')&&!html.includes('telegram.org'));
  const urls=[...html.matchAll(/(?:src=|href=|"three":\s*)"([^"]+)"/g)].map(m=>m[1]);
  for(const u of urls){assert(u.startsWith('/'));const r=await fetch(base+u);assert.equal(r.status,200,u);await r.arrayBuffer()}
  console.log('Local HTTP entry and resources OK:',urls.length)
 }finally{child.kill()}
});
