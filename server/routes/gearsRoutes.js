"use strict";
const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { ensureUserState } = require("../systems/user");
const { makeId } = require("../systems/ids");
const { getCrop } = require("../config/crops");
const { ensureGarden, syncGardenFruits } = require("../systems/cropSystem");
const {
  ensureShopRotation,
  getOffer,
  getRemainingStock,
  consumeStock,
  publicRotation
} = require("../systems/shopRotation");
const {
  GEAR_SHOP,
  getNextGearPrice,
  isGearMaxed,
  getWeightCap,
  roundKg
} = require("../config/gears");

function cleanId(value) {
  return String(value || "").trim();
}

function ensureGearState(user) {
  ensureUserState(user);
  for (const gearId of Object.keys(GEAR_SHOP)) {
    user.gears[gearId] = Math.max(0, Math.floor(Number(user.gears[gearId] || 0)));
  }
}

function publicShopFor(user, db, now = Date.now()) {
  ensureGearState(user);
  const rotation = ensureShopRotation(db, now);
  const out = {};

  for (const [id, item] of Object.entries(GEAR_SHOP)) {
    const owned = Number(user.gears[id] || 0);
    const nextPriceGems = getNextGearPrice(id, owned);
    const isMaxed = item.type === "permanent" ? isGearMaxed(id, owned) : false;
    const offer = getOffer(rotation, "gears", id);
    const stock = getRemainingStock(user, rotation, "gears", id);
    const priceGems = item.type === "consumable" ? item.priceGems : nextPriceGems;

    out[id] = {
      ...item,
      owned,
      level: item.type === "permanent" ? owned : 0,
      maxLevel: item.maxLevel || null,
      priceGems,
      nextPriceGems,
      isMaxed,
      availabilityChance: offer.chance,
      availableThisRotation: offer.available,
      stock,
      canBuy: offer.available && stock > 0 && !isMaxed && Number.isFinite(Number(priceGems)) && user.paidGems >= Number(priceGems),
      buttonText: isMaxed
        ? "ĐÃ MAX"
        : !offer.available
          ? "KHÔNG CÓ TRONG ĐỢT"
          : stock <= 0
            ? "HẾT LƯỢT MUA"
            : item.type === "consumable"
              ? `MUA ${item.priceGems}💎`
              : owned <= 0
                ? `MUA ${nextPriceGems}💎`
                : `NÂNG LÊN LV.${owned + 1} - ${nextPriceGems}💎`
    };
  }
  return out;
}

function buyOrUpgrade(user, gearId) {
  const item = GEAR_SHOP[gearId];
  if (!item) return { ok: false, error: "INVALID_GEAR", message: "Trang bị không tồn tại." };

  ensureGearState(user);
  const owned = Number(user.gears[gearId] || 0);

  if (item.type === "consumable") {
    const price = Number(item.priceGems || 0);
    if (user.paidGems < price) return { ok: false, error: "NOT_ENOUGH_GEMS", message: "Không đủ Gems." };
    user.paidGems -= price;
    user.gears[gearId] = owned + 1;
    return { ok: true, action: "buy", gearId, level: 0, priceGems: price, message: `Đã mua ${item.name}.` };
  }

  if (owned >= Number(item.maxLevel || 0)) {
    return { ok: false, error: "MAX_LEVEL", message: `${item.name} đã đạt cấp tối đa.` };
  }

  const price = getNextGearPrice(gearId, owned);
  if (!Number.isFinite(price) || price < 1) return { ok: false, error: "PRICE_ERROR", message: "Lỗi giá nâng cấp." };
  if (user.paidGems < price) return { ok: false, error: "NOT_ENOUGH_GEMS", message: "Không đủ Gems." };

  user.paidGems -= price;
  user.gears[gearId] = owned + 1;
  return {
    ok: true,
    action: owned <= 0 ? "buy" : "upgrade",
    gearId,
    level: user.gears[gearId],
    maxLevel: item.maxLevel,
    priceGems: price,
    message: owned <= 0 ? `Đã mua ${item.name} Lv.1.` : `Đã nâng ${item.name} lên Lv.${user.gears[gearId]}.`
  };
}

router.get("/inventory", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureGearState(user);
    const now = Date.now();
    const rotation = ensureShopRotation(db, now);
    return {
      status: 200,
      body: {
        ok: true,
        paidGems: user.paidGems,
        earnedCoins: user.earnedCoins,
        gears: user.gears,
        shop: publicShopFor(user, db, now),
        rotation: publicRotation(rotation, now)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

async function handleBuy(req, res, permanentOnly = false) {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    const gearId = cleanId(req.body.gearId);
    const item = GEAR_SHOP[gearId];
    if (!item) return { status: 400, body: { error: "INVALID_GEAR", message: "Trang bị không tồn tại." } };
    if (permanentOnly && item.type !== "permanent") {
      return { status: 400, body: { error: "NOT_UPGRADABLE", message: "Vật phẩm này không thể nâng cấp." } };
    }

    ensureGearState(user);
    const now = Date.now();
    const rotation = ensureShopRotation(db, now);
    const offer = getOffer(rotation, "gears", gearId);
    const stock = getRemainingStock(user, rotation, "gears", gearId);

    if (!offer.available) {
      return {
        status: 409,
        body: {
          error: "GEAR_NOT_AVAILABLE",
          message: "Gear này không xuất hiện trong đợt hiện tại.",
          shop: publicShopFor(user, db, now),
          rotation: publicRotation(rotation, now)
        }
      };
    }
    if (stock < 1) {
      return {
        status: 400,
        body: {
          error: "GEAR_OUT_OF_STOCK",
          message: "Đã hết lượt mua Gear này trong đợt hiện tại.",
          shop: publicShopFor(user, db, now),
          rotation: publicRotation(rotation, now)
        }
      };
    }

    const purchase = buyOrUpgrade(user, gearId);
    if (!purchase.ok) {
      return {
        status: 400,
        body: { ...purchase, shop: publicShopFor(user, db, now), rotation: publicRotation(rotation, now) }
      };
    }

    if (!consumeStock(user, rotation, "gears", gearId, 1)) {
      // Hoàn tác an toàn nếu stock thay đổi bất ngờ trong cùng transaction.
      user.paidGems += Number(purchase.priceGems || 0);
      if (item.type === "consumable") user.gears[gearId] = Math.max(0, Number(user.gears[gearId] || 0) - 1);
      else user.gears[gearId] = Math.max(0, Number(user.gears[gearId] || 0) - 1);
      return { status: 409, body: { error: "GEAR_STOCK_CHANGED", message: "Kho Gear vừa thay đổi." } };
    }

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: purchase.action === "upgrade" ? "GEAR_UPGRADE" : "GEAR_BUY",
      detail: {
        gearId,
        level: purchase.level,
        priceGems: purchase.priceGems,
        rotationWindowId: rotation.windowId,
        stockLeft: getRemainingStock(user, rotation, "gears", gearId)
      },
      createdAt: now
    });

    return {
      status: 200,
      body: {
        ...purchase,
        paidGems: user.paidGems,
        gears: user.gears,
        shop: publicShopFor(user, db, now),
        rotation: publicRotation(rotation, now)
      }
    };
  });
  return res.status(result.status).json(result.body);
}

router.post("/buy", authMiddleware, antiDupe, (req, res) => handleBuy(req, res, false));
router.post("/upgrade", authMiddleware, antiDupe, (req, res) => handleBuy(req, res, true));

router.post("/apply/heavy-water", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };

    ensureGearState(user);
    ensureGarden(user);
    syncGardenFruits(user);

    if (user.gears.heavy_water_can <= 0) {
      return { status: 400, body: { error: "NO_HEAVY_WATER", message: "Không đủ bình Heavy Water." } };
    }

    const plotId = cleanId(req.body.plotId);
    const fruitId = cleanId(req.body.fruitId);
    const plot = user.garden.find(item => String(item.id) === plotId);
    if (!plot || !Array.isArray(plot.fruits)) {
      return { status: 404, body: { error: "PLOT_NOT_FOUND", message: "Không tìm thấy ô đất hoặc quả." } };
    }

    const fruit = plot.fruits.find(item => String(item.id) === fruitId);
    if (!fruit) return { status: 404, body: { error: "FRUIT_NOT_FOUND", message: "Không tìm thấy quả." } };
    if (fruit.status !== "ready") {
      return { status: 400, body: { error: "FRUIT_ALREADY_HARVESTED", message: "Quả đã được hái." } };
    }

    const applied = Math.max(0, Math.floor(Number(fruit.waterBoostsApplied || 0)));
    const maxUse = Number(GEAR_SHOP.heavy_water_can.maxUsePerFruit || 3);
    if (applied >= maxUse) {
      return { status: 400, body: { error: "WATER_LIMIT", message: `Quả này đã đạt giới hạn tưới tối đa ${maxUse} lần.` } };
    }

    const crop = getCrop(fruit.seedType || plot.seedType);
    const absoluteMax = Number(crop?.weight?.absoluteMaxKg || getWeightCap(fruit.seedType || plot.seedType));
    const cap = Math.max(0.01, Math.min(
      Number(crop?.weight?.heavyMaxKg || absoluteMax - 0.01),
      absoluteMax - 0.01
    ));
    const oldWeight = Number(fruit.weightKg || 0);
    if (fruit.hitAbsoluteMax || oldWeight >= cap) {
      return { status: 400, body: { error: "MAX_WEIGHT_CAP", message: "Quả đã đạt ngưỡng tăng trọng an toàn." } };
    }

    const oldValue = Number(fruit.valueCoins || 0);
    const bonusRatio = Math.max(0, Number(GEAR_SHOP.heavy_water_can.weightBonusRatio || 0.12));
    const newWeight = roundKg(Math.min(cap, oldWeight * (1 + bonusRatio)));
    const coinsPerKg = Number(fruit.baseCoinsPerKg || (oldWeight > 0 ? oldValue / oldWeight : 1));
    const newValue = Math.max(1, Math.floor(coinsPerKg * newWeight));

    user.gears.heavy_water_can -= 1;
    fruit.weightKg = newWeight;
    fruit.valueCoins = newValue;
    fruit.waterBoostsApplied = applied + 1;
    fruit.updatedAt = Date.now();

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "GEAR_HEAVY_WATER_APPLY",
      detail: { plotId, fruitId, oldWeight, newWeight, oldValue, newValue },
      createdAt: Date.now()
    });

    return {
      status: 200,
      body: {
        ok: true,
        serverTime: Date.now(),
        message: `Đã tưới Heavy Water: +${roundKg(newWeight - oldWeight)}kg.`,
        paidGems: user.paidGems,
        gears: user.gears,
        updatedFruit: { ...fruit },
        cap
      }
    };
  });

  return res.status(result.status).json(result.body);
});

module.exports = router;
