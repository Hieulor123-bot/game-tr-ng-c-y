'use strict';
const router=require('express').Router();
const {authMiddleware}=require('../systems/auth');
const {antiDupe}=require('../systems/antiDupe');
const {withDBLock}=require('../systems/db');
const {makeId}=require('../systems/ids');
const {creditEarnedCoins}=require('../systems/user');
const {getCrop}=require('../config/crops');
const {getXPState,getFruitXP,addXP}=require('../systems/xpSystem');
const {getEnergyState}=require('../systems/energySystem');
const {ensureGarden,syncGardenFruits,harvestAllReady,publicGarden}=require('../systems/cropSystem');
const {canStoreProduce}=require('../systems/inventoryCapacity');
const day=86400000;
const fail=error=>({status:409,body:{error}});
function state(u,now){
  const o=u.orchard??={soil:0,eggs:0,batches:0,delivered:0,badges:[],style:'plain'};
  const today=Math.floor(now/day),season=Math.floor(today/7)%4;
  if(o.week!==Math.floor(today/7)){o.week=Math.floor(today/7);o.delivered=0}
  const price=32+((today*7+season*3)%13);
  const produce=Object.values(u.inventory.produce).flat().sort((a,b)=>a.valueCoins-b.valueCoins);
  const first=produce[0];
  return {o,season,price,first,soilCost:100*(o.soil+1),today};
}
function view(u,t){
  const {o,season,price,first,soilCost}=state(u,t);
  return {ok:true,serverTime:t,season,price,soilCost,first,orchard:o,garden:publicGarden(u),inventory:u.inventory,
    earnedCoins:u.earnedCoins,xp:getXPState(u),energy:getEnergyState(u)};
}
function handle(write){
 return async(req,res)=>{
  const result=await withDBLock(db=>{
    const u=db.users[req.user.id],now=Date.now();
    if(!u)return {status:404,body:{error:'USER_NOT_FOUND'}};
    ensureGarden(u);syncGardenFruits(u);
    const {o,season,price,first,soilCost,today}=state(u,now);
    u.visitDays=[...new Set([...(u.visitDays||[]).filter(d=>d>=today-31),today])];
    const before=u.earnedCoins,op=req.body?.op;
    let count=0;
    if(write){
      switch(op){
       case 'water':
        for(const p of u.garden){
          if(p.status!=='growing'||p.wateredAt||p.growMs<=now-p.plantedAt+1000)continue;
          p.wateredAt=now;
          p.growMs=Math.max(now-p.plantedAt+1000,Math.round(p.growMs*.9));count++;
        }
        if(!count)return fail('NO_DRY_CROP');
        break;
       case 'reap':
        for(const p of u.garden){
          if(p.status!=='fruit_ready')continue;
          const crop=getCrop(p.seedType),n=p.fruits.filter(f=>f.status==='ready').length;
          if(!crop||!n||!canStoreProduce(u,n).ok)continue;
          const batch=harvestAllReady(u,p);
          if(!batch.ok)continue;
          count+=batch.harvested.length;addXP(u,getFruitXP(crop,batch.harvested.length));
        }
        if(!count)return fail('NOT_READY_OR_FULL');
        break;
       case 'soil':
        if(o.soil>=3||u.earnedCoins<soilCost)return fail('SOIL_LOCKED');
        u.earnedCoins-=soilCost;o.soil++;break;
       case 'greenhouse':
        if(o.greenhouse||u.level<3||u.earnedCoins<450)return fail('GREENHOUSE_LOCKED');
        u.earnedCoins-=450;o.greenhouse=true;break;
       case 'coop':
        if(o.coop||u.earnedCoins<120)return fail('COOP_LOCKED');
        u.earnedCoins-=120;o.coop=true;o.nextEgg=now+300000;break;
       case 'collect':
        if(!o.coop||now<o.nextEgg||o.eggs>=6)return fail('NO_EGG');
        count=Math.min(6-o.eggs,1+Math.floor((now-o.nextEgg)/300000));
        o.eggs+=count;o.nextEgg=now+300000;break;
       case 'cook':
        if(!first||first.id!==req.body.fruitId||!o.eggs||o.box)return fail('RECIPE_CHANGED');
        u.inventory.produce[first.seedType]=u.inventory.produce[first.seedType].filter(f=>f.id!==first.id);
        o.eggs--;o.box={value:first.valueCoins,ready:now+60000};break;
       case 'deliver':
        if(!o.box||now<o.box.ready||price!==req.body.price)return fail('CHECK_OFFER');
        creditEarnedCoins(u,o.box.value+price);o.box=null;o.batches++;o.delivered++;
        if(o.delivered>=3&&!o.badges.includes(season))o.badges.push(season);
        break;
       case 'style':
        if(!['plain','mint',...o.badges.map(String)].includes(req.body.style))return fail('STYLE_LOCKED');
        if(req.body.style==='mint'&&!o.mint){
          if(u.earnedCoins<80)return fail('NEED_COINS');
          u.earnedCoins-=80;o.mint=true;
        }
        o.style=req.body.style;break;
       default:return fail('UNKNOWN_ACTION');
      }
      db.transactions.push({id:makeId('tx'),userId:u.id,type:'ORCHARD_'+op.toUpperCase(),actionId:req.actionId,
       createdAt:now,detail:{count,coins:u.earnedCoins-before}});
    }
    return {status:200,body:{...view(u,now),count}};
  });
  res.status(result.status).json(result.body);
 };
}
router.get('/',authMiddleware,handle(false));
router.post('/',authMiddleware,antiDupe,handle(true));
module.exports=router;
