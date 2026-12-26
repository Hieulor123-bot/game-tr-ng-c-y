"use strict";
const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { ensureUserState, creditEarnedCoins } = require("../systems/user");
const { getInventoryUsage } = require("../systems/inventoryCapacity");
const { makeId } = require("../systems/ids");
const { getCrop, resolveCropId } = require("../config/crops");

function summarize(user) {
  const produce = user.inventory?.produce || {};
  const rows = [];
  let totalCount = 0;
  let totalWeightKg = 0;
  let totalCoins = 0;
  for (const [rawId, items] of Object.entries(produce)) {
    const cropId = resolveCropId(rawId);
    const crop = getCrop(cropId);
    if (!crop || !Array.isArray(items) || !items.length) continue;
    const count = items.length;
    const weightKg = items.reduce((sum, item) => sum + Number(item.weightKg || 0), 0);
    const coins = items.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.valueCoins || 0))), 0);
    rows.push({ cropId, name: crop.name, icon: crop.icon || "🌱", count, weightKg, coins });
    totalCount += count;
    totalWeightKg += weightKg;
    totalCoins += coins;
  }
  rows.sort((a,b) => b.coins - a.coins || a.name.localeCompare(b.name));
  return { rows, totalCount, totalWeightKg, totalCoins };
}

router.get("/preview", authMiddleware, async (req,res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status:404, body:{ error:"USER_NOT_FOUND" } };
    ensureUserState(user);
    return { status:200, body:{ ok:true, summary:summarize(user), earnedCoins:user.earnedCoins, inventory:user.inventory, inventoryUsage:getInventoryUsage(user) } };
  });
  res.status(result.status).json(result.body);
});

router.post("/all", authMiddleware, antiDupe, async (req,res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status:404, body:{ error:"USER_NOT_FOUND" } };
    ensureUserState(user);
    const summary = summarize(user);
    if (!summary.totalCount) return { status:400, body:{ error:"NO_PRODUCE_TO_SELL", message:"Kho nông sản đang trống." } };
    user.inventory.produce = {};
    const credit = creditEarnedCoins(user, summary.totalCoins);
    const sold = { ...summary, creditedCoins: credit.credited, balanceCapped: credit.capped };
    db.transactions.push({ id:makeId("tx"), actionId:req.actionId, userId:user.id, type:"SELL_PRODUCE_ALL", detail:sold, createdAt:Date.now() });
    return { status:200, body:{ ok:true, sold, earnedCoins:user.earnedCoins, inventory:user.inventory, inventoryUsage:getInventoryUsage(user) } };
  });
  res.status(result.status).json(result.body);
});

router.post("/crop", authMiddleware, antiDupe, async (req,res) => {
  const cropId = resolveCropId(req.body.cropId);
  if (!cropId) return res.status(400).json({ error:"INVALID_CROP" });
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status:404, body:{ error:"USER_NOT_FOUND" } };
    ensureUserState(user);
    const items = Array.isArray(user.inventory.produce?.[cropId]) ? user.inventory.produce[cropId] : [];
    if (!items.length) return { status:400, body:{ error:"NO_PRODUCE_TO_SELL", message:"Không có nông sản loại này." } };
    const crop = getCrop(cropId);
    const sold = { cropId, name:crop.name, icon:crop.icon || "🌱", count:items.length, weightKg:items.reduce((s,x)=>s+Number(x.weightKg||0),0), coins:items.reduce((s,x)=>s+Math.max(0,Math.floor(Number(x.valueCoins||0))),0) };
    delete user.inventory.produce[cropId];
    const credit = creditEarnedCoins(user, sold.coins);
    sold.creditedCoins = credit.credited;
    sold.balanceCapped = credit.capped;
    db.transactions.push({ id:makeId("tx"), actionId:req.actionId, userId:user.id, type:"SELL_PRODUCE_CROP", detail:sold, createdAt:Date.now() });
    return { status:200, body:{ ok:true, sold, earnedCoins:user.earnedCoins, inventory:user.inventory, inventoryUsage:getInventoryUsage(user) } };
  });
  res.status(result.status).json(result.body);
});
module.exports = router;
