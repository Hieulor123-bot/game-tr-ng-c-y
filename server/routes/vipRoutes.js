const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { getVIPState, buyVIP } = require("../systems/vipSystem");
const { getEnergyState } = require("../systems/energySystem");
const vipConfig = require("../config/vip");
const { ensureUserState } = require("../systems/user");
const { makeId } = require("../systems/ids");

router.get("/", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);

    return {
      status: 200,
      body: {
        ok: true,
        vip: getVIPState(user),
        energy: getEnergyState(user),
        paidGems: Number(user.paidGems || 0),
        tiers: vipConfig.tiers
      }
    };
  });

  res.status(result.status).json(result.body);
});

router.post("/buy", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureUserState(user);
    const tierId = String(req.body.tierId || "").trim();
    const buy = buyVIP(user, tierId);

    if (!buy.ok) return { status: 400, body: buy };

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "VIP_BUY",
      detail: { tierId, vip: buy.vip, paidGemsLeft: user.paidGems },
      createdAt: Date.now()
    });

    return {
      status: 200,
      body: {
        ok: true,
        vip: buy.vip,
        energy: getEnergyState(user),
        paidGems: user.paidGems
      }
    };
  });

  res.status(result.status).json(result.body);
});

module.exports = router;
