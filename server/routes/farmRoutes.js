"use strict";
const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { ensureUserState } = require("../systems/user");
const { makeId } = require("../systems/ids");
const { getCrop, resolveCropId } = require("../config/crops");
const { addXP, getFruitXP, getXPState } = require("../systems/xpSystem");
const { consumeEnergy, getEnergyState } = require("../systems/energySystem");
const {
  ensureGarden,
  syncGardenFruits,
  publicGarden,
  harvestAllReady,
  getAllPlantingQuotas,
  checkPlantLimit,
  resetPlot
} = require("../systems/cropSystem");
const energyConfig = require("../config/energy");
const mutations = require("../config/mutations");
const { getGrowthReduction } = require("../config/gears");
const { secureUnitRandom } = require("../systems/harvestWeight");
const { getInventoryUsage, canStoreProduce } = require("../systems/inventoryCapacity");

function rollPlotMutation() {
  for (const mutation of mutations) {
    if (secureUnitRandom() < Number(mutation.chance || 0)) {
      return {
        id: mutation.id,
        name: mutation.name,
        icon: mutation.icon,
        weightBonusRatio: Math.max(0, Math.min(0.35, Number(mutation.weightBonusRatio || 0))),
        weightMultiplier: Math.max(1, Math.min(1.35, Number(mutation.multiplier || 1))),
        multiplier: Math.max(1, Math.min(1.35, Number(mutation.multiplier || 1)))
      };
    }
  }
  return null;
}

router.get("/state", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);
    ensureGarden(user);
    syncGardenFruits(user);

    return {
      status: 200,
      body: {
        ok: true,
        serverTime: Date.now(),
        garden: publicGarden(user),
        plantLimits: getAllPlantingQuotas(user),
        inventory: user.inventory,
        inventoryUsage: getInventoryUsage(user),
        energy: getEnergyState(user),
        xp: getXPState(user)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

router.post("/plant", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);
    ensureGarden(user);
    syncGardenFruits(user);

    const plotId = String(req.body.plotId || "").trim();
    const seedType = resolveCropId(req.body.seedType);
    const crop = getCrop(seedType);
    if (!crop) return { status: 400, body: { error: "INVALID_SEED_TYPE" } };

    const plot = user.garden.find(item => String(item.id) === plotId);
    if (!plot) return { status: 404, body: { error: "PLOT_NOT_FOUND" } };
    if (plot.status !== "empty" || plot.seedType) {
      return { status: 400, body: { error: "PLOT_NOT_EMPTY" } };
    }

    const seedCount = Number(user.inventory.seeds[seedType] || 0);
    if (seedCount <= 0) return { status: 400, body: { error: "NOT_ENOUGH_SEED" } };

    const limitResult = checkPlantLimit(user, crop);
    if (!limitResult.ok) {
      return {
        status: 409,
        body: {
          error: limitResult.error,
          message: `${crop.name} đã đạt giới hạn ${limitResult.quota.limit} cây.`,
          quota: limitResult.quota
        }
      };
    }

    const cost = Number(energyConfig.plantCost[seedType] || 3);
    const energyResult = consumeEnergy(user, cost);
    if (!energyResult.ok) {
      return { status: 400, body: { error: "NOT_ENOUGH_ENERGY", energy: getEnergyState(user) } };
    }

    user.inventory.seeds[seedType] = seedCount - 1;
    const growthBoost = getGrowthReduction(user);
    plot.seedType = seedType;
    plot.wateredAt = 0;
    plot.plantedAt = Date.now();
    plot.growMs = Math.max(1000, Math.round(Number(crop.growMs || 0) * (1 - growthBoost.reduction) * (1 - .04 * Math.min(3,user.orchard?.soil || 0))));
    if(user.orchard?.greenhouse && /^plot_[1-8]$/.test(plotId)){
      plot.growMs=Math.max(1000,Math.round(plot.growMs*.9));
      plot.wateredAt=plot.plantedAt;
    }
    plot.status = "growing";
    plot.mutation = rollPlotMutation();
    plot.gearEffects = {
      growthSprinklerLevel: growthBoost.level,
      growTimeReduction: growthBoost.reduction
    };
    plot.fruits = [];
    plot.harvestCount = 0;
    plot.lastHarvestRoll = null;
    plot.lastHarvestedAt = 0;
    plot.fruitSpawnedAt = 0;

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "PLANT_SEED",
      detail: {
        plotId,
        seedType,
        energyCost: cost,
        mutation: plot.mutation,
        gearEffects: plot.gearEffects
      },
      createdAt: Date.now()
    });

    return {
      status: 200,
      body: {
        ok: true,
        serverTime: Date.now(),
        plot,
        inventory: user.inventory,
        plantLimits: getAllPlantingQuotas(user),
        energy: getEnergyState(user)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

router.post("/harvest", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);
    ensureGarden(user);
    syncGardenFruits(user);

    const plotId = String(req.body.plotId || "").trim();
    const plot = user.garden.find(item => String(item.id) === plotId);
    if (!plot) return { status: 404, body: { error: "PLOT_NOT_FOUND" } };

    if (plot.status === "growing" || plot.status === "fruit_cooldown") {
      const readyAt = Number(plot.plantedAt || 0) + Number(plot.growMs || 0);
      if (Date.now() < readyAt) {
        return { status: 400, body: { error: "PLANT_NOT_READY", readyAt, serverTime: Date.now() } };
      }
      syncGardenFruits(user);
    }

    if (plot.status !== "fruit_ready" || !Array.isArray(plot.fruits)) {
      return { status: 400, body: { error: "PLANT_NOT_READY", serverTime: Date.now() } };
    }

    const crop = getCrop(plot.seedType);
    if (!crop) return { status: 400, body: { error: "PLANT_NOT_FOUND" } };

    const readyFruitCount = Array.isArray(plot.fruits)
      ? plot.fruits.filter(fruit => fruit.status === "ready").length
      : 0;
    const capacity = canStoreProduce(user, readyFruitCount);
    if (!capacity.ok) {
      return {
        status: 409,
        body: {
          error: "BAG_FULL",
          message: `Balo chỉ còn ${capacity.usage.freeSlots}/${capacity.usage.limit} ô, cần ${capacity.requiredSlots} ô để hái.`,
          inventoryUsage: capacity.usage
        }
      };
    }

    const harvested = harvestAllReady(user, plot);
    if (!harvested.ok) return { status: 400, body: { error: harvested.error } };

    const xpGain = getFruitXP(crop, harvested.harvested.length);
    const xpResult = addXP(user, xpGain);

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "HARVEST",
      detail: {
        plotId,
        plantId: crop.id,
        reward: 0,
        storedValue: harvested.storedValue,
        xpGain,
        fruits: harvested.harvested.map(f => ({
          id: f.id,
          weightKg: f.weightKg,
          valueCoins: f.valueCoins,
          qualityBand: f.qualityBand,
          hitAbsoluteMax: f.hitAbsoluteMax,
          mutation: f.mutation,
          gearEffects: f.gearEffects
        }))
      },
      createdAt: Date.now()
    });

    return {
      status: 200,
      body: {
        ok: true,
        serverTime: Date.now(),
        reward: 0,
        storedValue: harvested.storedValue,
        fruits: harvested.harvested,
        earnedCoins: user.earnedCoins,
        inventory: user.inventory,
        inventoryUsage: getInventoryUsage(user),
        plot,
        plantLimits: getAllPlantingQuotas(user),
        xp: { ...xpResult, progress: xpResult.xp / xpResult.xpNeed },
        energy: getEnergyState(user)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

router.post("/clear", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);
    ensureGarden(user);

    const plotId = String(req.body.plotId || "").trim();
    const plot = user.garden.find(item => String(item.id) === plotId);
    if (!plot) return { status: 404, body: { error: "PLOT_NOT_FOUND" } };
    if (plot.status !== "withered" || !plot.seedType) {
      return { status: 400, body: { error: "PLOT_NOT_WITHERED" } };
    }

    const removedSeedType = plot.seedType;
    resetPlot(plot);

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "CLEAR_WITHERED_CROP",
      detail: { plotId, seedType: removedSeedType },
      createdAt: Date.now()
    });

    return {
      status: 200,
      body: {
        ok: true,
        serverTime: Date.now(),
        plot,
        plantLimits: getAllPlantingQuotas(user)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

module.exports = router;
