"use strict";

const { randomInt } = require("node:crypto");
const {
  ROTATION_MS,
  SEED_ROTATION,
  GEAR_ROTATION
} = require("../config/shopRotation");

const ONE_MILLION = 1_000_000;

function secureUnitRandom() {
  return randomInt(0, ONE_MILLION) / ONE_MILLION;
}

function randomStock(minStock, maxStock) {
  const min = Math.max(0, Math.floor(Number(minStock || 0)));
  const max = Math.max(min, Math.floor(Number(maxStock ?? min)));
  return max === min ? min : randomInt(min, max + 1);
}

function getRotationWindow(now = Date.now()) {
  const safeNow = Math.max(0, Math.floor(Number(now || Date.now())));
  const windowId = Math.floor(safeNow / ROTATION_MS);
  const startsAt = windowId * ROTATION_MS;
  return {
    windowId,
    startsAt,
    endsAt: startsAt + ROTATION_MS,
    refreshMs: ROTATION_MS
  };
}

function rollCategory(config) {
  const offers = {};
  for (const [itemId, rule] of Object.entries(config)) {
    const chance = Math.max(0, Math.min(1, Number(rule.chance || 0)));
    const available = chance >= 1 || secureUnitRandom() < chance;
    offers[itemId] = {
      available,
      stock: available ? randomStock(rule.minStock, rule.maxStock) : 0,
      chance
    };
  }
  return offers;
}

function ensureShopRotation(db, now = Date.now()) {
  const window = getRotationWindow(now);
  const current = db.shopRotation;

  if (
    !current ||
    typeof current !== "object" ||
    Number(current.windowId) !== window.windowId ||
    !current.seeds ||
    !current.gears
  ) {
    db.shopRotation = {
      version: 1,
      ...window,
      rolledAt: Math.floor(Number(now || Date.now())),
      seeds: rollCategory(SEED_ROTATION),
      gears: rollCategory(GEAR_ROTATION)
    };
  }

  return db.shopRotation;
}

function ensureUserRotationPurchases(user, windowId) {
  if (
    !user.shopRotationPurchases ||
    typeof user.shopRotationPurchases !== "object" ||
    Number(user.shopRotationPurchases.windowId) !== Number(windowId)
  ) {
    user.shopRotationPurchases = {
      windowId: Number(windowId),
      seeds: {},
      gears: {}
    };
  }

  if (!user.shopRotationPurchases.seeds || typeof user.shopRotationPurchases.seeds !== "object") {
    user.shopRotationPurchases.seeds = {};
  }
  if (!user.shopRotationPurchases.gears || typeof user.shopRotationPurchases.gears !== "object") {
    user.shopRotationPurchases.gears = {};
  }

  return user.shopRotationPurchases;
}

function getOffer(rotation, category, itemId) {
  const bucket = category === "gears" ? rotation?.gears : rotation?.seeds;
  const offer = bucket?.[itemId];
  if (!offer) return { available: false, stock: 0, chance: 0 };
  return {
    available: Boolean(offer.available),
    stock: Math.max(0, Math.floor(Number(offer.stock || 0))),
    chance: Math.max(0, Math.min(1, Number(offer.chance || 0)))
  };
}

function getRemainingStock(user, rotation, category, itemId) {
  const purchases = ensureUserRotationPurchases(user, rotation.windowId);
  const offer = getOffer(rotation, category, itemId);
  const bought = Math.max(0, Math.floor(Number(purchases[category]?.[itemId] || 0)));
  return Math.max(0, offer.stock - bought);
}

function consumeStock(user, rotation, category, itemId, quantity = 1) {
  const amount = Math.max(1, Math.floor(Number(quantity || 1)));
  const purchases = ensureUserRotationPurchases(user, rotation.windowId);
  const remaining = getRemainingStock(user, rotation, category, itemId);

  if (remaining < amount) return false;
  purchases[category][itemId] = Math.max(0, Math.floor(Number(purchases[category][itemId] || 0))) + amount;
  return true;
}

function publicRotation(rotation, now = Date.now()) {
  const serverNow = Math.floor(Number(now || Date.now()));
  return {
    windowId: Number(rotation.windowId),
    startsAt: Number(rotation.startsAt),
    endsAt: Number(rotation.endsAt),
    refreshMs: Number(rotation.refreshMs || ROTATION_MS),
    serverNow,
    remainingMs: Math.max(0, Number(rotation.endsAt) - serverNow)
  };
}

module.exports = {
  getRotationWindow,
  ensureShopRotation,
  ensureUserRotationPurchases,
  getOffer,
  getRemainingStock,
  consumeStock,
  publicRotation
};
