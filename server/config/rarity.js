"use strict";

const RARITY_PLANT_LIMITS = Object.freeze({
  common: Infinity,
  rare: 30,
  epic: 15,
  legendary: 1
});

const RARITY_PRESENTATION = Object.freeze({
  common: Object.freeze({ key: "common", label: "Common", color: "gray" }),
  rare: Object.freeze({ key: "rare", label: "Rare", color: "blue" }),
  epic: Object.freeze({ key: "epic", label: "Epic", color: "purple" }),
  legendary: Object.freeze({ key: "legendary", label: "Legendary", color: "gold" })
});

function normalizeRarity(value) {
  const key = String(value || "common").trim().toLowerCase();
  if (key === "uncommon") return "rare"; // Backward compatibility for legacy saves/config.
  if (Object.prototype.hasOwnProperty.call(RARITY_PLANT_LIMITS, key)) return key;
  return "common";
}

function getRarityPresentation(value) {
  return RARITY_PRESENTATION[normalizeRarity(value)];
}

function getPlantLimit(value) {
  return RARITY_PLANT_LIMITS[normalizeRarity(value)];
}

function publicPlantLimit(value) {
  const limit = getPlantLimit(value);
  return Number.isFinite(limit) ? limit : null;
}

module.exports = {
  RARITY_PLANT_LIMITS,
  RARITY_PRESENTATION,
  normalizeRarity,
  getRarityPresentation,
  getPlantLimit,
  publicPlantLimit
};
