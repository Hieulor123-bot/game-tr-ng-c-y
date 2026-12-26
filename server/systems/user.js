"use strict";
const { getCrop, resolveCropId } = require("../config/crops");

const CURRENCY_LIMITS = Object.freeze({
  earnedCoins: 5_000_000_000_000,
  paidGems: 100_000_000,
  rewardVND: 10_000_000,
  adTickets: 1_000_000
});

function safeNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeSeeds(seeds) {
  const out = {};
  for (const [rawId, rawCount] of Object.entries(seeds || {})) {
    const id = resolveCropId(rawId);
    if (!id) continue;
    const count = Math.min(1_000_000, Math.max(0, Math.floor(safeNumber(rawCount))));
    out[id] = Math.min(1_000_000, (out[id] || 0) + count);
  }
  return out;
}


function normalizeProduce(produce) {
  const out = {};
  const seenFruitIds = new Set();
  for (const [rawId, rawItems] of Object.entries(produce || {})) {
    const id = resolveCropId(rawId);
    const crop = getCrop(id);
    if (!crop || !Array.isArray(rawItems)) continue;
    out[id] = out[id] || [];
    rawItems.forEach((item, index) => {
      if (!item || typeof item !== "object") return;
      const harvestedAt = Math.max(0, safeNumber(item.harvestedAt));
      const fruitId = String(item.id || `legacy_${id}_${harvestedAt}_${index}`).slice(0, 180);
      if (seenFruitIds.has(fruitId)) return;
      seenFruitIds.add(fruitId);

      // Stored values are display/cache fields, never an authority. Recalculate
      // from the current server crop table and clamp impossible legacy weights.
      const maxWeightKg = Math.max(0.01, safeNumber(crop.weight?.absoluteMaxKg, 0.01));
      const weightKg = Math.min(maxWeightKg, Math.max(0.01, safeNumber(item.weightKg, 0.01)));
      const valueCoins = Math.max(1, Math.floor(weightKg * safeNumber(crop.weight?.coinPerKg, 1)));
      out[id].push({
        id: fruitId,
        seedType: id,
        weightKg,
        valueCoins,
        baseCoinsPerKg: safeNumber(crop.weight?.coinPerKg, 1),
        qualityBand: String(item.qualityBand || "normal").slice(0, 40),
        mutation: item.mutation ? String(item.mutation).slice(0, 40) : null,
        harvestedAt
      });
    });
    if (!out[id].length) delete out[id];
  }
  return out;
}

function clampCurrency(name, value, fallback = 0) {
  const limit = CURRENCY_LIMITS[name] || Number.MAX_SAFE_INTEGER;
  return Math.min(limit, Math.max(0, Math.floor(safeNumber(value, fallback))));
}

function creditEarnedCoins(user, amount) {
  const requested = Math.max(0, Math.floor(safeNumber(amount)));
  const before = clampCurrency("earnedCoins", user.earnedCoins);
  const after = Math.min(CURRENCY_LIMITS.earnedCoins, before + requested);
  user.earnedCoins = after;
  return { requested, credited: after - before, capped: after - before < requested, balance: after };
}

function ensureUserState(user) {
  if (!user || typeof user !== "object") return user;

  user.id = String(user.id || user.telegramId || "").trim();
  user.telegramId = String(user.telegramId || user.id || "").trim();
  user.username = String(user.username || "").slice(0, 80);
  user.createdAt = safeNumber(user.createdAt, Date.now());

  user.earnedCoins = clampCurrency("earnedCoins", user.earnedCoins ?? user.coins, 300);
  user.paidGems = clampCurrency("paidGems", user.paidGems);
  user.rewardVND = clampCurrency("rewardVND", user.rewardVND ?? user.vndBalance);
  user.uBalance = Math.max(0, safeNumber(user.uBalance));
  user.adTickets = clampCurrency("adTickets", user.adTickets);

  user.level = Math.max(1, Math.floor(safeNumber(user.level, 1)));
  user.xp = Math.max(0, Math.floor(safeNumber(user.xp)));
  user.totalXp = Math.max(0, Math.floor(safeNumber(user.totalXp)));

  user.energy = Math.max(0, safeNumber(user.energy, 105));
  user.lastEnergyUpdate = safeNumber(user.lastEnergyUpdate, Date.now());

  user.exchangeToday = Math.max(0, Math.floor(safeNumber(user.exchangeToday)));
  user.lastExchangeDate = String(user.lastExchangeDate || "");

  user.inventory = user.inventory && typeof user.inventory === "object" ? user.inventory : {};
  user.inventory.seeds = normalizeSeeds(user.inventory.seeds || {});
  user.inventory.produce = normalizeProduce(user.inventory.produce || {});

  user.garden = Array.isArray(user.garden) ? user.garden : [];
  user.pets = Array.isArray(user.pets) ? user.pets : [];
  user.activePets = Array.isArray(user.activePets) ? user.activePets.slice(0, 3) : [];
  user.gears = user.gears && typeof user.gears === "object" ? user.gears : {};
  user.boosts = user.boosts && typeof user.boosts === "object" ? user.boosts : {};
  user.vip = user.vip && typeof user.vip === "object" ? user.vip : { tier: null, expiresAt: 0 };
  user.riskScore = Math.max(0, Math.min(100, Math.floor(safeNumber(user.riskScore))));

  return user;
}

function findUser(db, id) {
  if (!db || !db.users) return null;
  const target = String(id || "").trim();
  if (!target) return null;
  if (db.users[target]) return ensureUserState(db.users[target]);

  const entry = Object.entries(db.users).find(([, user]) => {
    const ids = [user?.id, user?.telegramId, user?.uid, user?.tgId]
      .filter(v => v !== undefined && v !== null)
      .map(String);
    return ids.includes(target);
  });

  if (!entry) return null;
  return ensureUserState(entry[1]);
}

module.exports = {
  CURRENCY_LIMITS,
  safeNumber,
  clampCurrency,
  creditEarnedCoins,
  normalizeSeeds,
  normalizeProduce,
  ensureUserState,
  findUser
};
