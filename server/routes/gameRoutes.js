"use strict";
const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { withDBLock } = require("../systems/db");
const { calculateRisk } = require("../systems/antiDupe");
const { ensureUserState } = require("../systems/user");
const { ensureGarden, syncGardenFruits } = require("../systems/cropSystem");
const { getRate } = require("../systems/rate");
const { getXPState } = require("../systems/xpSystem");
const { getEnergyState } = require("../systems/energySystem");
const { getVIPState } = require("../systems/vipSystem");
const plants = require("../config/plants");
const petConfig = require("../config/pets");

router.get("/me", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);
    ensureGarden(user);
    syncGardenFruits(user);
    user.riskScore = calculateRisk(user);

    return {
      status: 200,
      body: {
        ok: true,
        user,
        plants,
        petConfig,
        rate: getRate(),
        xp: getXPState(user),
        energy: getEnergyState(user),
        vip: getVIPState(user)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

router.get("/rate", authMiddleware, (req, res) => res.json(getRate()));
module.exports = router;
