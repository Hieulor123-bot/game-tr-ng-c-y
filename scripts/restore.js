'use strict';
// Offline only. Never use a server-supplied path or an uploaded file from a stranger.
const fs=require('fs'),path=require('path'),assert=require('assert');
if(process.argv.length!==4)throw Error('node scripts/restore.js SNAPSHOT TARGET');
const source=path.resolve(process.argv[2]),target=path.resolve(process.argv[3]);
if(source===target)throw Error('Use a separate snapshot');
const data=fs.readFileSync(source,'utf8').replace(/^\uFEFF/,'');
const value=JSON.parse(data);
assert(value && value.users && typeof value.users==='object'&&!Array.isArray(value.users));
assert(Array.isArray(value.transactions));
fs.mkdirSync(path.dirname(target),{recursive:true});
const stamp=Date.now();
const tmp=target+'.'+stamp+'.tmp';
fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});
if(fs.existsSync(target))fs.copyFileSync(target,target+'.'+stamp+'.previous',fs.constants.COPYFILE_EXCL);
fs.renameSync(tmp,target);
assert.equal(fs.readFileSync(target,'utf8'),data);
console.log('Restore verified. Keep .previous for rollback.');
