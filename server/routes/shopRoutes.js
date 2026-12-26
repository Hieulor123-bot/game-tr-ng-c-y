"use strict";
const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { ensureUserState, safeNumber } = require("../systems/user");
const { makeId } = require("../systems/ids");
const { getCrop } = require("../config/crops");
const { countActiveCrops, getPlantingQuota } = require("../systems/cropSystem");
const {
  ensureShopRotation,
  getOffer,
  getRemainingStock,
  consumeStock,
  publicRotation
} = require("../systems/shopRotation");
const shopConfig = require("../config/shop");
const { isAdminId } = require("../systems/adminCommands");
const { canAddSeedType, getInventoryUsage } = require("../systems/inventoryCapacity");

function publicWallet(user) {
  return {
    earnedCoins: user.earnedCoins,
    paidGems: user.paidGems,
    rewardVND: user.rewardVND,
    adTickets: user.adTickets,
    level: user.level
  };
}

function isAdminShopUser(user) {
  return isAdminId(user?.telegramId || user?.id);
}

function listShopItems(user, db, now = Date.now()) {
  const rotation = ensureShopRotation(db, now);
  const activeCounts = countActiveCrops(user);
  const adminBypass = isAdminShopUser(user);

  return Object.values(shopConfig.items)
    .sort((a, b) => safeNumber(a.sort) - safeNumber(b.sort))
    .map(item => {
      const crop = getCrop(item.seedId);
      const offer = getOffer(rotation, "seeds", item.itemId);
      const left = getRemainingStock(user, rotation, "seeds", item.itemId);
      const quota = getPlantingQuota(user, crop, activeCounts);
      const requiredLevel = safeNumber(item.unlockLevel);
      const unlockedByLevel = user.level >= requiredLevel;
      const unlocked = unlockedByLevel || adminBypass;
      const affordable = user[item.currency] >= safeNumber(item.price);

      return {
        itemId: item.itemId,
        seedId: crop.id,
        name: crop.name,
        icon: crop.icon,
        qty: safeNumber(item.qty, 1),
        currency: item.currency,
        price: safeNumber(item.price),
        unlockLevel: requiredLevel,
        unlocked,
        unlockedByLevel,
        adminBypass,
        affordable,
        growMs: crop.growMs,
        baseValue: crop.baseValue,
        rarity: crop.rarity,
        rarityKey: crop.rarityKey,
        plantLimit: quota.limit,
        plantedCount: quota.planted,
        remainingPlantSlots: quota.remaining,
        plantLimitReached: quota.reached,
        pricePerKg: crop.weight.coinPerKg,
        maxWeightKg: crop.weight.absoluteMaxKg,
        maxWeightChance: crop.weight.maxChance,
        yieldMin: crop.yield.min,
        yieldMax: crop.yield.max,
        maxHarvests: crop.weight.maxHarvests,
        regrowMs: crop.weight.cooldownMs,
        availabilityChance: offer.chance,
        availableThisRotation: offer.available,
        stock: left,
        canBuy: offer.available && left > 0 && unlocked && affordable
      };
    });
}

router.get("/", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureUserState(user);

    const now = Date.now();
    const rotation = ensureShopRotation(db, now);
    return {
      status: 200,
      body: {
        ok: true,
        items: listShopItems(user, db, now),
        wallet: publicWallet(user),
        inventory: user.inventory,
        rotation: publicRotation(rotation, now)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

router.post("/buy", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureUserState(user);

    const itemId = String(req.body.itemId || "").trim();
    const times = Number(req.body.times ?? 1);
    if (!Number.isSafeInteger(times) || times < 1 || times > 99) {
      return { status: 400, body: { error: "INVALID_BUY_TIMES" } };
    }

    const item = shopConfig.items[itemId];
    if (!item) return { status: 400, body: { error: "SHOP_ITEM_NOT_FOUND" } };
    const crop = getCrop(item.seedId);
    if (!crop) return { status: 500, body: { error: "SHOP_CROP_CONFIG_ERROR" } };

    const adminBypass = isAdminShopUser(user);
    if (!adminBypass && user.level < safeNumber(item.unlockLevel)) {
      return { status: 403, body: { error: "LEVEL_TOO_LOW", needLevel: safeNumber(item.unlockLevel) } };
    }

    const currency = item.currency;
    if (!["earnedCoins", "paidGems"].includes(currency)) {
      return { status: 500, body: { error: "INVALID_SHOP_CURRENCY" } };
    }

    const now = Date.now();
    const rotation = ensureShopRotation(db, now);
    const offer = getOffer(rotation, "seeds", itemId);
    if (!offer.available) {
      return {
        status: 409,
        body: {
          error: "SHOP_ITEM_NOT_AVAILABLE",
          message: "Hạt giống này không xuất hiện trong đợt hiện tại.",
          rotation: publicRotation(rotation, now)
        }
      };
    }

    const stockLeft = getRemainingStock(user, rotation, "seeds", itemId);
    if (stockLeft < times) {
      return {
        status: 400,
        body: {
          error: "SHOP_OUT_OF_STOCK",
          message: "Đã hết lượt mua trong đợt hiện tại.",
          stock: stockLeft,
          rotation: publicRotation(rotation, now)
        }
      };
    }

    const totalCost = safeNumber(item.price) * times;
    if (user[currency] < totalCost) {
      return {
        status: 400,
        body: { error: "NOT_ENOUGH_BALANCE", currency, need: totalCost, balance: user[currency] }
      };
    }

    // Validate every condition before mutating either the wallet or the
    // per-rotation stock. Failed purchases must be side-effect free.
    const capacity = canAddSeedType(user, crop.id);
    if (!capacity.ok) {
      return {
        status: 409,
        body: {
          error: "BAG_FULL",
          message: `Balo đã đủ ${capacity.usage.limit} ô. Hãy trồng hạt hoặc bán nông sản trước.`,
          inventoryUsage: capacity.usage
        }
      };
    }

    if (!consumeStock(user, rotation, "seeds", itemId, times)) {
      return { status: 409, body: { error: "SHOP_STOCK_CHANGED", message: "Kho đợt này vừa thay đổi." } };
    }

    const gainQty = Math.max(1, Math.floor(safeNumber(item.qty, 1))) * times;
    user[currency] -= totalCost;
    user.inventory.seeds[crop.id] = Math.max(0, Math.floor(safeNumber(user.inventory.seeds[crop.id]))) + gainQty;

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "SHOP_BUY_SEED",
      detail: {
        itemId,
        seedId: crop.id,
        qty: gainQty,
        times,
        currency,
        totalCost,
        rotationWindowId: rotation.windowId,
        stockLeft: getRemainingStock(user, rotation, "seeds", itemId)
      },
      createdAt: now
    });

    return {
      status: 200,
      body: {
        ok: true,
        bought: { itemId, seedId: crop.id, qty: gainQty, times, currency, totalCost },
        wallet: publicWallet(user),
        inventory: user.inventory,
        inventoryUsage: getInventoryUsage(user),
        items: listShopItems(user, db, now),
        rotation: publicRotation(rotation, now)
      }
    };
  });
  return res.status(result.status).json(result.body);
});

module.exports = router;
