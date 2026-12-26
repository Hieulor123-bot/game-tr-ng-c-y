"use strict";

const weightConfig = require("../config/weight");
const { CROPS, getCrop, resolveCropId } = require("../config/crops");
const { getPlantLimit, publicPlantLimit } = require("../config/rarity");
const {
  generateBaseHarvest,
  roundKg,
  secureUnitRandom
} = require("./harvestWeight");
const {
  applyLuckyPickerWeight,
  applyAtomicLensWeight,
  getGrowthReduction
} = require("../config/gears");
const { ensureUserState, safeNumber } = require("./user");
const { makeId } = require("./ids");

function nowMs() { return Date.now(); }
function rand(min, max, rng = secureUnitRandom) { return rng() * (max - min) + min; }

function isFertilizerActive(user) {
  return safeNumber(user?.boosts?.mutationFertilizerUntil) > nowMs();
}

const GARDEN_PLOT_COUNT = 64;

function createEmptyPlot(id) {
  return {
    id,
    seedType: null,
    wateredAt: 0,
    plantedAt: 0,
    growMs: 0,
    status: "empty",
    mutation: null,
    gearEffects: null,
    fruits: [],
    harvestCount: 0,
    lastHarvestedAt: 0,
    fruitSpawnedAt: 0
  };
}

function normalizeGardenPlot(plot, fallbackId) {
  const next = plot && typeof plot === "object" ? plot : createEmptyPlot(fallbackId);
  next.id = String(next.id || fallbackId);
  if (next.seedType) next.seedType = resolveCropId(next.seedType) || String(next.seedType);
  next.status = String(next.status || (next.seedType ? "growing" : "empty"));
  next.plantedAt = safeNumber(next.plantedAt);
  next.growMs = safeNumber(next.growMs);
  next.harvestCount = Math.max(0, Math.floor(safeNumber(next.harvestCount)));
  next.lastHarvestedAt = Math.max(0, safeNumber(next.lastHarvestedAt));
  next.fruitSpawnedAt = Math.max(0, safeNumber(next.fruitSpawnedAt));
  next.fruits = Array.isArray(next.fruits) ? next.fruits : [];
  if (!next.seedType || next.status === "empty") {
    next.seedType = null;
    next.status = "empty";
    next.harvestCount = 0;
  }
  return next;
}

function ensureGarden(user, count = GARDEN_PLOT_COUNT) {
  ensureUserState(user);
  const targetCount = Math.max(1, Math.floor(safeNumber(count, GARDEN_PLOT_COUNT)));
  const byId = new Map();
  const extras = [];

  for (let index = 0; index < user.garden.length; index += 1) {
    const normalized = normalizeGardenPlot(user.garden[index], `plot_${index + 1}`);
    if (!byId.has(normalized.id)) byId.set(normalized.id, normalized);
    else extras.push(normalized);
  }

  const ordered = [];
  for (let i = 1; i <= targetCount; i += 1) {
    const id = `plot_${i}`;
    ordered.push(byId.get(id) || createEmptyPlot(id));
    byId.delete(id);
  }

  // Preserve future/legacy plots rather than deleting player progress.
  for (const plot of byId.values()) ordered.push(plot);
  ordered.push(...extras);
  user.garden = ordered;
  return user.garden;
}

function isPlotOccupyingLimit(plot) {
  return Boolean(plot?.seedType && String(plot.status || "empty") !== "empty");
}

function countActiveCrops(user) {
  ensureGarden(user);
  const counts = new Map();
  for (const plot of user.garden) {
    if (!isPlotOccupyingLimit(plot)) continue;
    const cropId = resolveCropId(plot.seedType) || String(plot.seedType);
    counts.set(cropId, (counts.get(cropId) || 0) + 1);
  }
  return counts;
}

function getPlantingQuota(user, cropOrId, counts = null) {
  const crop = typeof cropOrId === "object" ? cropOrId : getCrop(cropOrId);
  if (!crop) return null;
  const activeCounts = counts || countActiveCrops(user);
  const planted = activeCounts.get(crop.id) || 0;
  const limit = getPlantLimit(crop.rarityKey || crop.rarity);
  return {
    cropId: crop.id,
    rarity: crop.rarity,
    rarityKey: crop.rarityKey,
    planted,
    limit: Number.isFinite(limit) ? limit : null,
    remaining: Number.isFinite(limit) ? Math.max(0, limit - planted) : null,
    reached: Number.isFinite(limit) ? planted >= limit : false
  };
}

function getAllPlantingQuotas(user) {
  const counts = countActiveCrops(user);
  const out = {};
  for (const crop of CROPS) out[crop.id] = getPlantingQuota(user, crop, counts);
  return out;
}

function checkPlantLimit(user, cropOrId) {
  const quota = getPlantingQuota(user, cropOrId);
  return quota && quota.reached
    ? { ok: false, error: "CROP_PLANT_LIMIT_REACHED", quota }
    : { ok: true, quota };
}

function rollFruitMutation(crop, user, rng = secureUnitRandom) {
  const config = weightConfig.fruitMutation || {};
  const mutations = Object.values(config.mutations || {})
    .filter(mutation => !mutation.onlyIfAllowAtomic || crop.weight.allowAtomic);
  const baseTotal = mutations.reduce((sum, mutation) => sum + safeNumber(mutation.chance), 0);
  const fertilizer = isFertilizerActive(user) ? safeNumber(config.fertilizerBoostChance) : 0;
  const totalChance = Math.min(baseTotal + fertilizer, safeNumber(config.maxTotalMutationChance, 0.15));
  if (rng() > totalChance) return null;

  const sum = mutations.reduce((acc, mutation) => acc + safeNumber(mutation.chance), 0) || 1;
  let roll = rng() * sum;
  for (const mutation of mutations) {
    roll -= safeNumber(mutation.chance);
    if (roll <= 0) return mutation;
  }
  return mutations[0] || null;
}

function generateFruitFromBase(plot, user, crop, index, baseFruit, rng = secureUnitRandom) {
  let weightKg = safeNumber(baseFruit?.weightKg, crop.weight.normalMinKg);
  const absoluteMax = Math.max(0.01, safeNumber(crop.weight.absoluteMaxKg, crop.weight.capKg));
  const isAbsoluteMax = Boolean(baseFruit?.hitAbsoluteMax);
  const mutation = isAbsoluteMax ? null : rollFruitMutation(crop, user, rng);
  let mutationId = "none";
  let mutationLabel = "None";
  let mutationIcon = "";

  if (mutation) {
    mutationId = mutation.id;
    mutationLabel = mutation.label;
    mutationIcon = mutation.icon || "";
    if (mutation.id === "atomic") {
      weightKg = rand(mutation.fixedMin, mutation.fixedMax, rng);
    } else {
      weightKg *= rand(mutation.minMul, mutation.maxMul, rng);
    }
  }

  if (!isAbsoluteMax) {
    weightKg = applyLuckyPickerWeight(user, crop.id, weightKg);
  }
  const atomicLens = isAbsoluteMax
    ? { weightKg, level: Number(user.gears?.atomic_lens || 0), triggered: false, chance: 0 }
    : applyAtomicLensWeight(user, crop.id, weightKg, rng);
  // Exact absolute max is reserved for the single 0.3% server roll.
  // Mutations and Gear may improve a normal fruit, but can never manufacture
  // the jackpot weight through multiplication or rounding.
  const finalWeightCap = isAbsoluteMax
    ? absoluteMax
    : Math.max(0.01, absoluteMax - 0.01);
  const savedPlotMultiplier = safeNumber(
    plot.mutation?.weightMultiplier ?? plot.mutation?.multiplier,
    1
  );
  const plotMutationWeightMultiplier = isAbsoluteMax
    ? 1
    : Math.max(1, Math.min(1.35, savedPlotMultiplier));
  weightKg = roundKg(Math.min(
    finalWeightCap,
    atomicLens.weightKg * plotMutationWeightMultiplier
  ));

  // The displayed kg is the complete source of value. No hidden price multiplier.
  const valueCoins = Math.max(1, Math.floor(weightKg * crop.weight.coinPerKg));

  return {
    id: makeId(`fr_${crop.id}_${index}`),
    seedType: crop.id,
    weightKg,
    valueCoins,
    baseCoinsPerKg: crop.weight.coinPerKg,
    plotMutationWeightMultiplier,
    qualityBand: String(baseFruit?.qualityBand || "normal"),
    hitAbsoluteMax: isAbsoluteMax,
    mutation: mutationId,
    mutationLabel,
    mutationIcon,
    harvestNumber: Math.max(1, Math.floor(safeNumber(plot.harvestCount)) + 1),
    gearEffects: {
      luckyPickerLevel: Number(user.gears?.lucky_picker || 0),
      atomicLensLevel: atomicLens.level,
      atomicLensTriggered: atomicLens.triggered,
      atomicLensChance: atomicLens.chance
    },
    waterBoostsApplied: 0,
    status: "ready",
    spawnedAt: nowMs()
  };
}

function generateOneFruit(plot, user, index = 0, rng = secureUnitRandom) {
  const crop = getCrop(plot.seedType);
  if (!crop) return null;
  const batch = generateBaseHarvest(crop, safeNumber(plot.harvestCount), rng);
  const baseFruit = batch.fruits[Math.min(index, Math.max(0, batch.fruits.length - 1))];
  return baseFruit ? generateFruitFromBase(plot, user, crop, index, baseFruit, rng) : null;
}

function generateFruitsForPlot(plot, user, rng = secureUnitRandom) {
  const crop = getCrop(plot.seedType);
  if (!crop) return [];
  const batch = generateBaseHarvest(crop, safeNumber(plot.harvestCount), rng);
  plot.lastHarvestRoll = {
    hitAbsoluteMax: batch.hitAbsoluteMax,
    harvestMultiplier: batch.harvestMultiplier,
    yieldMin: batch.yieldRange?.min || 0,
    yieldMax: batch.yieldRange?.max || 0
  };
  return batch.fruits.map((baseFruit, index) =>
    generateFruitFromBase(plot, user, crop, index, baseFruit, rng)
  );
}

function hasReadyFruit(plot) {
  return Array.isArray(plot.fruits) && plot.fruits.some(fruit => fruit.status === "ready");
}

function plotCanSpawnFruits(plot, at = nowMs()) {
  const crop = getCrop(plot.seedType);
  if (!crop || !plot.seedType || plot.status === "empty" || plot.status === "withered" || hasReadyFruit(plot)) {
    return false;
  }

  if (plot.status === "fruit_cooldown") {
    const readyAt = safeNumber(plot.plantedAt) + safeNumber(plot.growMs, crop.weight.cooldownMs);
    return at >= readyAt;
  }

  if (["growing", "ready", "grown", "fruit_ready"].includes(plot.status)) {
    return at >= safeNumber(plot.plantedAt) + safeNumber(plot.growMs, crop.growMs);
  }

  return false;
}

function syncGardenFruits(user, rng = secureUnitRandom, at = nowMs()) {
  ensureGarden(user);
  let changed = false;
  for (const plot of user.garden) {
    if (!plot?.seedType) continue;
    if (plotCanSpawnFruits(plot, at)) {
      plot.fruits = generateFruitsForPlot(plot, user, rng);
      plot.status = "fruit_ready";
      plot.fruitSpawnedAt = at;
      changed = true;
    }
  }
  return changed;
}

function publicGarden(user) {
  ensureGarden(user);
  return user.garden.map(plot => {
    const crop = getCrop(plot.seedType);
    return {
      id: plot.id,
      status: plot.status,
      seedType: plot.seedType,
      plantedAt: plot.plantedAt,
      wateredAt: plot.wateredAt || 0,
      growMs: plot.growMs,
      harvestCount: Math.max(0, Math.floor(safeNumber(plot.harvestCount))),
      maxHarvests: crop ? crop.weight.maxHarvests : 0,
      mutation: plot.mutation || null,
      gearEffects: plot.gearEffects || null,
      fruits: Array.isArray(plot.fruits) ? plot.fruits.filter(fruit => fruit.status === "ready") : [],
      lastHarvestedAt: plot.lastHarvestedAt || 0,
      fruitSpawnedAt: plot.fruitSpawnedAt || 0
    };
  });
}

function resetPlot(plot) {
  const id = String(plot?.id || "");
  Object.assign(plot, createEmptyPlot(id));
  return plot;
}

function enterPerennialCooldown(plot, crop, user, at = nowMs()) {
  const growthBoost = getGrowthReduction(user);
  const baseCooldown = safeNumber(crop.weight.cooldownMs, crop.growMs);
  plot.fruits = [];
  plot.status = "fruit_cooldown";
  plot.lastHarvestedAt = at;
  plot.plantedAt = at;
  plot.growMs = Math.max(1000, Math.round(baseCooldown * (1 - growthBoost.reduction)));
  plot.gearEffects = {
    growthSprinklerLevel: growthBoost.level,
    growTimeReduction: growthBoost.reduction
  };
  plot.fruitSpawnedAt = 0;
}

function witherPlot(plot, at = nowMs()) {
  plot.fruits = [];
  plot.status = "withered";
  plot.lastHarvestedAt = at;
  plot.plantedAt = 0;
  plot.growMs = 0;
  plot.fruitSpawnedAt = 0;
}

function finalizePlotAfterFruitHarvest(plot, user, at = nowMs()) {
  const crop = getCrop(plot.seedType);
  if (!crop) return;
  const remaining = (plot.fruits || []).some(fruit => fruit.status === "ready");
  if (remaining) {
    plot.status = "fruit_ready";
    return;
  }

  plot.harvestCount = Math.max(0, Math.floor(safeNumber(plot.harvestCount))) + 1;
  if (crop.weight.type !== "perennial") {
    resetPlot(plot);
    return;
  }

  if (plot.harvestCount >= crop.weight.maxHarvests) {
    witherPlot(plot, at);
    return;
  }

  enterPerennialCooldown(plot, crop, user, at);
}

function harvestFruit(user, plot, fruitId, at = nowMs()) {
  if (!plot || !Array.isArray(plot.fruits)) return { ok: false, error: "NO_FRUITS_ON_PLOT" };
  const fruit = plot.fruits.find(item => String(item.id) === String(fruitId));
  if (!fruit) return { ok: false, error: "FRUIT_NOT_FOUND" };
  if (fruit.status !== "ready") return { ok: false, error: "FRUIT_ALREADY_HARVESTED" };

  fruit.status = "harvested";
  fruit.harvestedAt = at;
  user.inventory = user.inventory && typeof user.inventory === "object" ? user.inventory : {};
  user.inventory.produce = user.inventory.produce && typeof user.inventory.produce === "object" ? user.inventory.produce : {};
  user.inventory.produce[fruit.seedType] = Array.isArray(user.inventory.produce[fruit.seedType]) ? user.inventory.produce[fruit.seedType] : [];
  user.inventory.produce[fruit.seedType].push({ ...fruit });
  finalizePlotAfterFruitHarvest(plot, user, at);
  return { ok: true, gained: 0, storedValue: Math.max(0, Math.floor(safeNumber(fruit.valueCoins))), fruit: { ...fruit }, plot };
}

function harvestAllReady(user, plot, at = nowMs()) {
  const ready = Array.isArray(plot?.fruits) ? plot.fruits.filter(fruit => fruit.status === "ready") : [];
  if (!ready.length) return { ok: false, error: "NO_FRUITS_ON_PLOT" };
  let storedValue = 0;
  const harvested = [];
  user.inventory = user.inventory && typeof user.inventory === "object" ? user.inventory : {};
  user.inventory.produce = user.inventory.produce && typeof user.inventory.produce === "object" ? user.inventory.produce : {};
  for (const fruit of ready) {
    fruit.status = "harvested";
    fruit.harvestedAt = at;
    storedValue += Math.max(0, Math.floor(safeNumber(fruit.valueCoins)));
    const seedType = String(fruit.seedType || plot.seedType);
    user.inventory.produce[seedType] = Array.isArray(user.inventory.produce[seedType]) ? user.inventory.produce[seedType] : [];
    user.inventory.produce[seedType].push({ ...fruit });
    harvested.push({ ...fruit });
  }
  finalizePlotAfterFruitHarvest(plot, user, at);
  return { ok: true, reward: 0, storedValue, harvested, plot };
}

module.exports = {
  GARDEN_PLOT_COUNT,
  isFertilizerActive,
  ensureGarden,
  isPlotOccupyingLimit,
  countActiveCrops,
  getPlantingQuota,
  getAllPlantingQuotas,
  checkPlantLimit,
  generateOneFruit,
  generateFruitsForPlot,
  syncGardenFruits,
  publicGarden,
  resetPlot,
  harvestFruit,
  harvestAllReady,
  finalizePlotAfterFruitHarvest
};
