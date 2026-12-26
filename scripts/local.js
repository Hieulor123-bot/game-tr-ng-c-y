'use strict';
const path=require('node:path'),crypto=require('node:crypto');
process.chdir(path.join(__dirname,'..'));
Object.assign(process.env,{NODE_ENV:'development',DEV_AUTH:'true',DISABLE_TELEGRAM_BOT:'true',BOT_TOKEN:'',ADMIN_KEY:'',AD_PROVIDER_SECRET:'',JWT_SECRET:crypto.randomBytes(48).toString('hex'),DB_PATH:path.resolve(process.argv[2]||'local/farm.json'),LOCAL_FARM:'1'});
const app=require('../server/index').createApp();
app.listen(9261,'127.0.0.1',()=>{
 console.log('Bloom Garden V8.3 alpha 1 | http://127.0.0.1:9261/ | Ctrl+C to stop');
 if(process.platform==='win32'&&process.env.BG_OPEN==='yes')require('node:child_process').spawn('cmd.exe',['/d','/c','start','','http://127.0.0.1:9261/'],{stdio:'ignore'}).unref();
});
