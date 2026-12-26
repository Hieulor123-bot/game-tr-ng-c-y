"use strict";
const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { ensureUserState } = require("../systems/user");
const { makeId } = require("../systems/ids");
const { getCrop } = require("../config/crops");
const { addXP, getFruitXP, getXPState } = require("../systems/xpSystem");
const { canStoreProduce, getInventoryUsage } = require("../systems/inventoryCapacity");
const {
  ensureGarden,
  syncGardenFruits,
  publicGarden,
  harvestFruit,
  isFertilizerActive,
  getAllPlantingQuotas
} = require("../systems/cropSystem");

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
        earnedCoins: user.earnedCoins,
        fertilizerActive: isFertilizerActive(user),
        garden: publicGarden(user),
        plantLimits: getAllPlantingQuotas(user),
        xp: getXPState(user)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

router.post("/sync", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);
    ensureGarden(user);
    const changed = syncGardenFruits(user);

    return {
      status: 200,
      body: {
        ok: true,
        changed,
        earnedCoins: user.earnedCoins,
        garden: publicGarden(user),
        plantLimits: getAllPlantingQuotas(user)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

router.post("/harvest-fruit", authMiddleware, antiDupe, async (req, res) => {
  const plotId = String(req.body.plotId || "").trim();
  const fruitId = String(req.body.fruitId || "").trim();
  if (!plotId || !fruitId) {
    return res.status(400).json({ error: "MISSING_PARAMS", message: "Thiếu plotId hoặc fruitId." });
  }

  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);
    ensureGarden(user);
    syncGardenFruits(user);

    const plot = user.garden.find(item => String(item.id) === plotId);
    if (!plot) return { status: 404, body: { error: "PLOT_NOT_FOUND" } };

    const crop = getCrop(plot.seedType);
    if (!crop) return { status: 400, body: { error: "CROP_WEIGHT_CONFIG_NOT_FOUND" } };

    const capacity = canStoreProduce(user, 1);
    if (!capacity.ok) {
      return {
        status: 409,
        body: {
          error: "BAG_FULL",
          message: `Balo đã đủ ${capacity.usage.limit} ô. Hãy bán nông sản trước khi hái.`,
          inventoryUsage: capacity.usage
        }
      };
    }

    const harvested = harvestFruit(user, plot, fruitId);
    if (!harvested.ok) {
      const status = harvested.error === "FRUIT_NOT_FOUND" ? 404 : 400;
      return { status, body: { error: harvested.error } };
    }

    const xpGain = getFruitXP(crop, 1);
    const xp = addXP(user, xpGain);

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "HARVEST_FRUIT",
      detail: {
        plotId,
        fruitId,
        seedType: crop.id,
        weightKg: harvested.fruit.weightKg,
        mutation: harvested.fruit.mutation,
        qualityBand: harvested.fruit.qualityBand,
        hitAbsoluteMax: harvested.fruit.hitAbsoluteMax,
        gearEffects: harvested.fruit.gearEffects,
        gained: harvested.gained,
        xpGain
      },
      createdAt: Date.now()
    });

    return {
      status: 200,
      body: {
        ok: true,
        gained: harvested.gained,
        earnedCoins: user.earnedCoins,
        harvestedFruit: harvested.fruit,
        inventoryUsage: getInventoryUsage(user),
        plot,
        garden: publicGarden(user),
        plantLimits: getAllPlantingQuotas(user),
        xp
      }
    };
  });

  return res.status(result.status).json(result.body);
});

module.exports = router;
