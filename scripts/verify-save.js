'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
if(!process.argv[2])throw Error('node scripts/verify-save.js path/to/db.json');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bloom-check-'));
process.env.DB_PATH=path.join(dir,'copy.json');
try {
 fs.copyFileSync(path.resolve(process.argv[2]),process.env.DB_PATH);
 const db=require('../server/systems/db'),{ensureGarden}=require('../server/systems/cropSystem');
 const d=db.readDB(),original=JSON.stringify(d.users);
 db.writeDB(d);assert.equal(JSON.stringify(db.readDB().users),original);
 const values=u=>[u.earnedCoins,u.paidGems,u.rewardVND,Object.values(u.inventory?.produce||{}).flat().length,
  Object.values(u.inventory?.seeds||{}).reduce((a,b)=>a+Number(b),0),u.garden?.filter(p=>p.seedType).length];
 let changes=0;
 for(const u of Object.values(d.users)){const before=values(u);ensureGarden(u);if(JSON.stringify(before)!==JSON.stringify(values(u)))changes++}
 console.log('Round trip passed. Accounts with balance, inventory totals or planted count changes:',changes);
 if(changes)process.exitCode=1;
} finally {fs.rmSync(dir,{recursive:true,force:true})}
