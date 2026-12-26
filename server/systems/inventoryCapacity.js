"use strict";

const BAG_SLOT_LIMIT = 40;

function positiveSeedEntries(user) {
  return Object.entries(user?.inventory?.seeds || {}).filter(([, count]) => Number(count || 0) > 0);
}

function produceItems(user) {
  return Object.values(user?.inventory?.produce || {}).flatMap(items => Array.isArray(items) ? items : []);
}

function getInventoryUsage(user) {
  const seedSlots = positiveSeedEntries(user).length;
  const produceSlots = produceItems(user).length;
  const usedSlots = seedSlots + produceSlots;
  return { limit: BAG_SLOT_LIMIT, usedSlots, freeSlots: Math.max(0, BAG_SLOT_LIMIT - usedSlots), seedSlots, produceSlots, overCapacity: usedSlots > BAG_SLOT_LIMIT };
}

function canAddSeedType(user, seedType) {
  const existing = Number(user?.inventory?.seeds?.[seedType] || 0) > 0;
  const usage = getInventoryUsage(user);
  return { ok: existing || usage.freeSlots >= 1, existing, usage, requiredSlots: existing ? 0 : 1 };
}

function canStoreProduce(user, count = 1) {
  const requiredSlots = Math.max(0, Math.floor(Number(count || 0)));
  const usage = getInventoryUsage(user);
  return { ok: usage.freeSlots >= requiredSlots, usage, requiredSlots };
}

module.exports = { BAG_SLOT_LIMIT, getInventoryUsage, canAddSeedType, canStoreProduce };
