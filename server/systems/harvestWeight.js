"use strict";

const { randomInt } = require("node:crypto");

const NON_JACKPOT_BANDS = Object.freeze({
  normal: 0.702106,
  heavy: 0.220662,
  giant: 0.077232
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function secureUnitRandom() {
  return randomInt(0, 0x100000000) / 0x100000000;
}

function safeUnitRandom(rng = secureUnitRandom) {
  const value = Number(rng());
  if (!Number.isFinite(value)) return 0.5;
  return clamp(value, 0, 0.9999999999999999);
}

function randomIntInclusive(min, max, rng = secureUnitRandom) {
  const low = Math.ceil(Math.min(min, max));
  const high = Math.floor(Math.max(min, max));
  return low + Math.floor(safeUnitRandom(rng) * (high - low + 1));
}

function roundKg(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function triangularRatio(mode = 0.5, rng = secureUnitRandom) {
  const normalizedMode = clamp(Number(mode), 0.001, 0.999);
  const u = safeUnitRandom(rng);
  if (u < normalizedMode) return Math.sqrt(u * normalizedMode);
  return 1 - Math.sqrt((1 - u) * (1 - normalizedMode));
}

function sampleCropRatio(model, rng = secureUnitRandom) {
  const a = safeUnitRandom(rng);
  const b = safeUnitRandom(rng);
  const c = safeUnitRandom(rng);
  const d = safeUnitRandom(rng);

  switch (String(model || "generic")) {
    case "carrot":
      return Math.pow(a, 2.4);
    case "wheat":
      return (a + b + c + d) / 4;
    case "corn":
      return triangularRatio(0.48, rng);
    case "cabbage":
      return 1 - Math.pow(1 - a, 1.55);
    case "tomato":
      return Math.pow(a, 2.8);
    case "watermelon":
      return clamp((Math.pow(a, 0.85) + Math.pow(b, 1.4)) / 2, 0, 1);
    case "pineapple":
      return (a + b + c) / 3;
    case "grape":
      return Math.pow((a + b) / 2, 1.35);
    default:
      return triangularRatio(0.5, rng);
  }
}

function sampleBetween(min, max, model, rng = secureUnitRandom) {
  const low = Number(min);
  const high = Math.max(low, Number(max));
  return low + (high - low) * sampleCropRatio(model, rng);
}

function getHarvestMultiplier(crop, harvestCount = 0) {
  const multipliers = crop?.weight?.harvestMultipliers;
  if (!Array.isArray(multipliers) || multipliers.length === 0) return 1;
  const index = clamp(Math.floor(Number(harvestCount) || 0), 0, multipliers.length - 1);
  return clamp(Number(multipliers[index]) || 1, 0.05, 1);
}

function getYieldRange(crop, harvestCount = 0) {
  const baseMin = Math.max(1, Math.floor(Number(crop?.yield?.min || 1)));
  const baseMax = Math.max(baseMin, Math.floor(Number(crop?.yield?.max || baseMin)));
  if (crop?.weight?.type !== "perennial") return { min: baseMin, max: baseMax };

  const multiplier = getHarvestMultiplier(crop, harvestCount);
  // Quantity falls more slowly than weight, so later harvests still feel useful.
  const quantityFactor = 0.65 + multiplier * 0.35;
  const min = Math.max(1, Math.floor(baseMin * quantityFactor));
  const max = Math.max(min, Math.floor(baseMax * quantityFactor));
  return { min, max };
}

function selectWeightBand(rng = secureUnitRandom) {
  const roll = safeUnitRandom(rng);
  if (roll < NON_JACKPOT_BANDS.normal) return "normal";
  if (roll < NON_JACKPOT_BANDS.normal + NON_JACKPOT_BANDS.heavy) return "heavy";
  return "giant";
}

function sampleNonJackpotWeight(crop, harvestMultiplier, rng = secureUnitRandom) {
  const weight = crop.weight;
  const absoluteMax = Math.max(0.01, Number(weight.absoluteMaxKg));
  const oneCentBelowMax = Math.max(0.01, absoluteMax - 0.01);
  const band = selectWeightBand(rng);

  let minKg;
  let maxKg;
  if (band === "normal") {
    minKg = weight.normalMinKg;
    maxKg = weight.normalMaxKg;
  } else if (band === "heavy") {
    minKg = Math.min(oneCentBelowMax, Number(weight.normalMaxKg) + 0.01);
    maxKg = Math.min(oneCentBelowMax, Number(weight.heavyMaxKg));
  } else {
    minKg = Math.min(oneCentBelowMax, Number(weight.heavyMaxKg) + 0.01);
    maxKg = oneCentBelowMax;
  }

  const sampled = sampleBetween(minKg, Math.max(minKg, maxKg), weight.model, rng);
  return {
    weightKg: roundKg(clamp(sampled * harvestMultiplier, 0.01, oneCentBelowMax)),
    qualityBand: band
  };
}

/**
 * Rolls once per plot harvest, not once per fruit. This prevents crops with
 * many fruits from receiving an unfairly higher 0.3% absolute-max chance.
 */
function generateBaseHarvest(crop, harvestCount = 0, rng = secureUnitRandom) {
  if (!crop?.weight) return { fruits: [], hitAbsoluteMax: false, harvestMultiplier: 1 };

  const harvestMultiplier = getHarvestMultiplier(crop, harvestCount);
  const yieldRange = getYieldRange(crop, harvestCount);
  const count = randomIntInclusive(yieldRange.min, yieldRange.max, rng);
  const maxChance = clamp(Number(crop.weight.maxChance ?? 0.003), 0, 1);
  const hitAbsoluteMax = safeUnitRandom(rng) < maxChance;
  const maxIndex = hitAbsoluteMax ? randomIntInclusive(0, count - 1, rng) : -1;
  const fruits = [];

  for (let index = 0; index < count; index += 1) {
    if (index === maxIndex) {
      fruits.push({
        weightKg: roundKg(crop.weight.absoluteMaxKg),
        qualityBand: "absolute_max",
        hitAbsoluteMax: true
      });
      continue;
    }

    const sampled = sampleNonJackpotWeight(crop, harvestMultiplier, rng);
    fruits.push({ ...sampled, hitAbsoluteMax: false });
  }

  return {
    fruits,
    hitAbsoluteMax,
    harvestMultiplier,
    yieldRange
  };
}

module.exports = {
  NON_JACKPOT_BANDS,
  secureUnitRandom,
  safeUnitRandom,
  randomIntInclusive,
  roundKg,
  triangularRatio,
  sampleCropRatio,
  getHarvestMultiplier,
  getYieldRange,
  generateBaseHarvest
};
