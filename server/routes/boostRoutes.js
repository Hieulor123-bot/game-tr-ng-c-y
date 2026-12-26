"use strict";
const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const boostConfig = require("../config/boost");
const { ensureUserState } = require("../systems/user");
const { makeId } = require("../systems/ids");
const {
  ensureShopRotation,
  getOffer,
  getRemainingStock,
  consumeStock,
  publicRotation
} = require("../systems/shopRotation");

const FERTILIZER_GEAR_ID = boostConfig.fertilizer.id;

function ensureUserBoostState(user) {
  ensureUserState(user);
  user.paidGems = Number(user.paidGems || 0);
  user.boosts = user.boosts || {};
  user.boosts.mutationFertilizerUntil = Number(user.boosts.mutationFertilizerUntil || 0);
}

function publicFertilizerOffer(user, rotation) {
  const offer = getOffer(rotation, "gears", FERTILIZER_GEAR_ID);
  const stock = getRemainingStock(user, rotation, "gears", FERTILIZER_GEAR_ID);
  const price = Number(boostConfig.fertilizer.priceGems || 15);
  return {
    ...boostConfig.fertilizer,
    availabilityChance: offer.chance,
    availableThisRotation: offer.available,
    stock,
    canBuy: offer.available && stock > 0 && user.paidGems >= price
  };
}

router.get("/state", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];

    if (!user) {
      return { status: 404, body: { error: "USER_NOT_FOUND" } };
    }

    ensureUserBoostState(user);

    const now = Date.now();
    const rotation = ensureShopRotation(db, now);
    const active = user.boosts.mutationFertilizerUntil > now;
    const timeLeftMs = active ? user.boosts.mutationFertilizerUntil - now : 0;

    return {
      status: 200,
      body: {
        ok: true,
        fertilizer: publicFertilizerOffer(user, rotation),
        fertilizerActive: active,
        timeLeftMs,
        endsAt: user.boosts.mutationFertilizerUntil,
        paidGems: user.paidGems,
        rotation: publicRotation(rotation, now)
      }
    };
  });

  res.status(result.status).json(result.body);
});

router.post("/fertilizer/buy", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];

    if (!user) {
      return { status: 404, body: { error: "USER_NOT_FOUND" } };
    }

    ensureUserBoostState(user);

    const now = Date.now();
    const rotation = ensureShopRotation(db, now);
    const offer = getOffer(rotation, "gears", FERTILIZER_GEAR_ID);
    const stock = getRemainingStock(user, rotation, "gears", FERTILIZER_GEAR_ID);

    if (!offer.available) {
      return {
        status: 409,
        body: {
          error: "FERTILIZER_NOT_AVAILABLE",
          message: "Phân bón không xuất hiện trong đợt Gear hiện tại.",
          fertilizer: publicFertilizerOffer(user, rotation),
          rotation: publicRotation(rotation, now)
        }
      };
    }

    if (stock < 1) {
      return {
        status: 400,
        body: {
          error: "FERTILIZER_OUT_OF_STOCK",
          message: "Đã hết lượt mua phân bón trong đợt hiện tại.",
          fertilizer: publicFertilizerOffer(user, rotation),
          rotation: publicRotation(rotation, now)
        }
      };
    }

    const cost = Number(boostConfig.fertilizer.priceGems || 15);

    if (user.paidGems < cost) {
      return {
        status: 400,
        body: {
          error: "NOT_ENOUGH_GEMS",
          message: "Không đủ Gem. Gem chỉ nạp qua Telegram Stars.",
          need: cost,
          balance: user.paidGems
        }
      };
    }

    if (!consumeStock(user, rotation, "gears", FERTILIZER_GEAR_ID, 1)) {
      return { status: 409, body: { error: "FERTILIZER_STOCK_CHANGED", message: "Kho Gear vừa thay đổi." } };
    }

    user.paidGems -= cost;

    const currentUntil = Number(user.boosts.mutationFertilizerUntil || 0);
    const startPoint = currentUntil > now ? currentUntil : now;

    user.boosts.mutationFertilizerUntil = startPoint + Number(boostConfig.fertilizer.durationMs || 600000);

    db.transactions = db.transactions || [];
    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "BUY_FERTILIZER_BOOST",
      detail: {
        costGems: cost,
        durationMs: boostConfig.fertilizer.durationMs,
        newUntil: user.boosts.mutationFertilizerUntil,
        rotationWindowId: rotation.windowId,
        stockLeft: getRemainingStock(user, rotation, "gears", FERTILIZER_GEAR_ID)
      },
      createdAt: now
    });

    return {
      status: 200,
      body: {
        ok: true,
        message: "Đã kích hoạt Phân Bón Thần Kỳ.",
        paidGems: user.paidGems,
        endsAt: user.boosts.mutationFertilizerUntil,
        timeLeftMs: user.boosts.mutationFertilizerUntil - now,
        fertilizer: publicFertilizerOffer(user, rotation),
        rotation: publicRotation(rotation, now)
      }
    };
  });

  res.status(result.status).json(result.body);
});

module.exports = router;
