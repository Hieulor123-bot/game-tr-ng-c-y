"use strict";

const { normalizeRarity, getRarityPresentation, publicPlantLimit } = require("./rarity");

/**
 * Nguồn dữ liệu cây trồng duy nhất của Bloom Garden.
 * Server quyết định toàn bộ giá, quota, sản lượng và cân nặng.
 * Client chỉ hiển thị dữ liệu public từ API.
 */
const CROPS = [
  {
    id: "grass", aliases: [], name: "Cỏ Non", icon: "🌱", rarity: "Common",
    growMs: 60_000, baseValue: 50,
    weight: { type: "single", minKg: 0.1, maxKg: 0.2, capKg: 3, maxFruits: 1, cooldownMs: 0 },
    shop: { itemId: "grass_seed_pack", qty: 5, currency: "earnedCoins", price: 100, unlockLevel: 0, sort: 1, dailyStock: 5000 }
  },

  // ===== Eight balanced production crops =====
  {
    id: "carrot", aliases: [], name: "Cà Rốt", icon: "🥕", rarity: "Common",
    growMs: 60_000, baseValue: 32,
    yield: { min: 1, max: 1 },
    weight: {
      type: "single", model: "carrot", coinPerKg: 80,
      normalMinKg: 0.20, normalMaxKg: 0.75, heavyMaxKg: 1.60, absoluteMaxKg: 3.50,
      maxChance: 0.003, cooldownMs: 0, maxHarvests: 1, harvestMultipliers: [1]
    },
    shop: { itemId: "carrot_seed_pack", qty: 1, currency: "earnedCoins", price: 20, unlockLevel: 0, sort: 2, dailyStock: 20000 }
  },
  {
    id: "wheat", aliases: [], name: "Lúa Mì", icon: "🌾", rarity: "Common",
    growMs: 240_000, baseValue: 264,
    yield: { min: 8, max: 14 },
    weight: {
      type: "single", model: "wheat", coinPerKg: 220,
      normalMinKg: 0.04, normalMaxKg: 0.14, heavyMaxKg: 0.28, absoluteMaxKg: 0.60,
      maxChance: 0.003, cooldownMs: 0, maxHarvests: 1, harvestMultipliers: [1]
    },
    shop: { itemId: "wheat_seed_pack", qty: 1, currency: "earnedCoins", price: 200, unlockLevel: 0, sort: 1.5, dailyStock: 15000 }
  },
  {
    id: "corn", aliases: [], name: "Ngô (Bắp)", icon: "🌽", rarity: "Common",
    growMs: 480_000, baseValue: 1070,
    yield: { min: 2, max: 4 },
    weight: {
      type: "single", model: "corn", coinPerKg: 1100,
      normalMinKg: 0.20, normalMaxKg: 0.45, heavyMaxKg: 0.90, absoluteMaxKg: 1.80,
      maxChance: 0.003, cooldownMs: 0, maxHarvests: 1, harvestMultipliers: [1]
    },
    shop: { itemId: "corn_seed_pack", qty: 1, currency: "earnedCoins", price: 1000, unlockLevel: 1, sort: 2.4, dailyStock: 10000 }
  },
  {
    id: "cabbage", aliases: [], name: "Bắp Cải", icon: "🥬", rarity: "Common",
    growMs: 900_000, baseValue: 9450,
    yield: { min: 1, max: 1 },
    weight: {
      type: "single", model: "cabbage", coinPerKg: 4500,
      normalMinKg: 1.20, normalMaxKg: 3.00, heavyMaxKg: 5.50, absoluteMaxKg: 10.00,
      maxChance: 0.003, cooldownMs: 0, maxHarvests: 1, harvestMultipliers: [1]
    },
    shop: { itemId: "cabbage_seed_pack", qty: 1, currency: "earnedCoins", price: 8000, unlockLevel: 2, sort: 2.6, dailyStock: 8000 }
  },
  {
    id: "tomato", aliases: [], name: "Cà Chua", icon: "🍅", rarity: "Rare",
    growMs: 1_500_000, baseValue: 19_000,
    yield: { min: 4, max: 8 },
    weight: {
      type: "perennial", model: "tomato", coinPerKg: 18_000,
      normalMinKg: 0.08, normalMaxKg: 0.28, heavyMaxKg: 0.60, absoluteMaxKg: 1.50,
      maxChance: 0.003, cooldownMs: 600_000, maxHarvests: 6,
      harvestMultipliers: [1.00, 0.92, 0.84, 0.76, 0.68, 0.60]
    },
    shop: { itemId: "tomato_seed_pack", qty: 1, currency: "earnedCoins", price: 50_000, unlockLevel: 3, sort: 3, dailyStock: 5000 }
  },
  {
    id: "watermelon", aliases: [], name: "Dưa Hấu", icon: "🍉", rarity: "Rare",
    growMs: 2_400_000, baseValue: 285_000,
    yield: { min: 1, max: 1 },
    weight: {
      type: "single", model: "watermelon", coinPerKg: 45_000,
      normalMinKg: 2.00, normalMaxKg: 6.50, heavyMaxKg: 15.00, absoluteMaxKg: 30.00,
      maxChance: 0.003, cooldownMs: 1_080_000, maxHarvests: 1,
      harvestMultipliers: [1.00, 0.85, 0.72, 0.60]
    },
    shop: { itemId: "watermelon_seed_pack", qty: 1, currency: "earnedCoins", price: 250_000, unlockLevel: 4, sort: 3.2, dailyStock: 3500 }
  },
  {
    id: "pineapple", aliases: [], name: "Dứa (Thơm)", icon: "🍍", rarity: "Epic",
    growMs: 4_200_000, baseValue: 525_000,
    yield: { min: 1, max: 1 },
    weight: {
      type: "perennial", model: "pineapple", coinPerKg: 250_000,
      normalMinKg: 1.00, normalMaxKg: 3.20, heavyMaxKg: 6.50, absoluteMaxKg: 12.00,
      maxChance: 0.003, cooldownMs: 1_800_000, maxHarvests: 4,
      harvestMultipliers: [1.00, 0.82, 0.68, 0.55]
    },
    shop: { itemId: "pineapple_seed_pack", qty: 1, currency: "earnedCoins", price: 750_000, unlockLevel: 6, sort: 3.4, dailyStock: 1800 }
  },
  {
    id: "grape", aliases: [], name: "Nho Hoàng Kim", icon: "🍇", rarity: "Epic",
    growMs: 7_200_000, baseValue: 840_000,
    yield: { min: 5, max: 7 },
    weight: {
      type: "perennial", model: "grape", coinPerKg: 120_000,
      normalMinKg: 0.55, normalMaxKg: 1.45, heavyMaxKg: 2.80, absoluteMaxKg: 10.00,
      maxChance: 0.003, cooldownMs: 1_500_000, maxHarvests: 7,
      harvestMultipliers: [1.00, 0.88, 0.76, 0.65, 0.55, 0.47, 0.40]
    },
    shop: { itemId: "grape_seed_pack", qty: 1, currency: "earnedCoins", price: 750_000, unlockLevel: 8, sort: 3.6, dailyStock: 1200 }
  },

  // ===== Legacy crops kept for backward compatibility =====
  {
    id: "sunflower", aliases: [], name: "Hướng Dương", icon: "🌻", rarity: "Uncommon",
    growMs: 420_000, baseValue: 1800,
    weight: { type: "single", minKg: 0.5, maxKg: 1, capKg: 10, maxFruits: 1, cooldownMs: 0 },
    shop: { itemId: "sunflower_seed_pack", qty: 2, currency: "earnedCoins", price: 1500, unlockLevel: 1, sort: 4, dailyStock: 1500 }
  },
  {
    id: "strawberry", aliases: [], name: "Dâu Đỏ", icon: "🍓", rarity: "Common",
    growMs: 600_000, baseValue: 1500,
    weight: { type: "perennial", minKg: 0.2, maxKg: 0.8, capKg: 15, maxFruits: 3, cooldownMs: 60_000, maxHarvests: 5, harvestMultipliers: [1.00, 0.85, 0.72, 0.60, 0.50] },
    shop: { itemId: "strawberry_seed_pack", qty: 2, currency: "earnedCoins", price: 5000, unlockLevel: 3, sort: 4.2, dailyStock: 1000 }
  },
  {
    id: "mushroom", aliases: [], name: "Nấm Sáng", icon: "🍄", rarity: "Uncommon",
    growMs: 1_800_000, baseValue: 10_000,
    weight: { type: "single", minKg: 0.3, maxKg: 0.8, capKg: 8, maxFruits: 1, cooldownMs: 0 }
  },
  {
    id: "pumpkin", aliases: [], name: "Bí Ngô", icon: "🎃", rarity: "Uncommon",
    growMs: 3_600_000, baseValue: 75_000,
    weight: { type: "single", minKg: 2, maxKg: 6, capKg: 25, maxFruits: 1, cooldownMs: 0 }
  },
  {
    id: "crystal", aliases: ["crystal_flower"], name: "Hoa Pha Lê", icon: "💎", rarity: "Rare",
    growMs: 7_200_000, baseValue: 500_000,
    weight: { type: "single", minKg: 0.5, maxKg: 1.5, capKg: 20, maxFruits: 1, cooldownMs: 0 }
  },
  {
    id: "gold_tree", aliases: [], name: "Cây Vàng", icon: "🌳", rarity: "Rare",
    growMs: 14_400_000, baseValue: 2_000_000,
    weight: { type: "perennial", minKg: 1, maxKg: 3, capKg: 30, maxFruits: 2, cooldownMs: 1_800_000, maxHarvests: 5, harvestMultipliers: [1.00, 0.82, 0.68, 0.55, 0.45] }
  },
  {
    id: "star_tree", aliases: [], name: "Cây Sao", icon: "⭐", rarity: "Epic",
    growMs: 21_600_000, baseValue: 5_000_000,
    weight: { type: "perennial", minKg: 1, maxKg: 4, capKg: 40, maxFruits: 2, cooldownMs: 2_700_000, maxHarvests: 5, harvestMultipliers: [1.00, 0.80, 0.65, 0.52, 0.42] }
  },
  {
    id: "dragon_tree", aliases: ["dragon_fruit"], name: "Cây Rồng", icon: "🐉", rarity: "Epic",
    growMs: 28_800_000, baseValue: 8_000_000,
    weight: { type: "perennial", minKg: 2, maxKg: 5, capKg: 50, maxFruits: 2, cooldownMs: 3_600_000, maxHarvests: 4, harvestMultipliers: [1.00, 0.78, 0.60, 0.45] }
  },
  {
    id: "galaxy", aliases: ["galaxy_tree", "cacao_galaxy"], name: "Cây Thiên Hà", icon: "🌌", rarity: "Legendary",
    growMs: 36_000_000, baseValue: 2_250_000,
    yield: { min: 1, max: 1 },
    weight: {
      type: "perennial", model: "galaxy", coinPerKg: 750_000,
      normalMinKg: 1.50, normalMaxKg: 3.00, heavyMaxKg: 6.00, absoluteMaxKg: 12.00,
      maxChance: 0.003, cooldownMs: 3_600_000, maxHarvests: 3,
      harvestMultipliers: [1.00, 0.65, 0.40], allowAtomic: false
    },
    shop: { itemId: "galaxy_seed_pack", qty: 1, currency: "paidGems", price: 25, unlockLevel: 0, sort: 6, dailyStock: 100 }
  }
].map((rawCrop) => {
  const rawWeight = rawCrop.weight || {};
  const yieldConfig = rawCrop.yield || {
    min: Math.max(1, Math.floor(Number(rawWeight.maxFruits || 1))),
    max: Math.max(1, Math.floor(Number(rawWeight.maxFruits || 1)))
  };
  const normalMinKg = Number(rawWeight.normalMinKg ?? rawWeight.minKg ?? 0.1);
  const normalMaxKg = Number(rawWeight.normalMaxKg ?? rawWeight.maxKg ?? normalMinKg);
  const heavyMaxKg = Number(rawWeight.heavyMaxKg ?? Math.max(normalMaxKg, normalMaxKg * 1.5));
  const absoluteMaxKg = Number(rawWeight.absoluteMaxKg ?? rawWeight.capKg ?? heavyMaxKg);
  const avgKg = (normalMinKg + normalMaxKg) / 2;
  const rarity = getRarityPresentation(rawCrop.rarity);
  const defaultPerennialMultipliers = [1.00, 0.82, 0.68, 0.56, 0.46];
  const maxHarvests = Math.max(1, Math.floor(Number(
    rawWeight.maxHarvests ?? (rawWeight.type === "perennial" ? defaultPerennialMultipliers.length : 1)
  )));
  const configuredMultipliers = Array.isArray(rawWeight.harvestMultipliers) && rawWeight.harvestMultipliers.length
    ? rawWeight.harvestMultipliers.map(value => Math.max(0.05, Number(value) || 1))
    : (rawWeight.type === "perennial" ? defaultPerennialMultipliers : [1]);
  const harvestMultipliers = Array.from({ length: maxHarvests }, (_, index) =>
    configuredMultipliers[Math.min(index, configuredMultipliers.length - 1)]
  );

  return {
    ...rawCrop,
    rarity: rarity.label,
    rarityKey: normalizeRarity(rawCrop.rarity),
    plantLimit: publicPlantLimit(rawCrop.rarity),
    yield: {
      min: Math.max(1, Math.floor(Number(yieldConfig.min || 1))),
      max: Math.max(1, Math.floor(Number(yieldConfig.max || yieldConfig.min || 1)))
    },
    weight: {
      ...rawWeight,
      model: String(rawWeight.model || rawCrop.id),
      coinPerKg: Math.max(1, Math.round(Number(rawWeight.coinPerKg || rawCrop.baseValue / Math.max(0.01, avgKg)))),
      normalMinKg,
      normalMaxKg,
      heavyMaxKg: Math.max(normalMaxKg, heavyMaxKg),
      absoluteMaxKg: Math.max(heavyMaxKg, absoluteMaxKg),
      maxChance: Math.max(0, Math.min(1, Number(rawWeight.maxChance ?? 0.003))),
      maxHarvests,
      harvestMultipliers,

      // Backward-compatible aliases used by older routes/gears.
      minKg: normalMinKg,
      maxKg: normalMaxKg,
      capKg: Math.max(heavyMaxKg, absoluteMaxKg),
      maxFruits: Math.max(1, Math.floor(Number(yieldConfig.max || 1))),
      cooldownMs: Math.max(0, Number(rawWeight.cooldownMs || 0)),
      allowAtomic: Boolean(rawWeight.allowAtomic)
    }
  };
});

function validateCropRegistry(crops) {
  const idsAndAliases = new Map();
  const shopItemIds = new Set();

  for (const crop of crops) {
    const id = String(crop?.id || "").trim().toLowerCase();
    if (!/^[a-z0-9_]+$/.test(id)) {
      throw new Error(`CROP_CONFIG_INVALID_ID: ${crop?.id}`);
    }

    for (const key of [id, ...(crop.aliases || []).map(alias => String(alias).trim().toLowerCase())]) {
      if (!key) continue;
      const owner = idsAndAliases.get(key);
      if (owner && owner !== id) {
        throw new Error(`CROP_CONFIG_DUPLICATE_KEY: ${key} (${owner}, ${id})`);
      }
      idsAndAliases.set(key, id);
    }

    if (!Number.isFinite(crop.growMs) || crop.growMs < 1_000) {
      throw new Error(`CROP_CONFIG_INVALID_GROW_MS: ${id}`);
    }
    if (!Number.isSafeInteger(crop.yield.min) || !Number.isSafeInteger(crop.yield.max) || crop.yield.min < 1 || crop.yield.max < crop.yield.min) {
      throw new Error(`CROP_CONFIG_INVALID_YIELD: ${id}`);
    }

    const weight = crop.weight;
    const orderedWeights = [weight.normalMinKg, weight.normalMaxKg, weight.heavyMaxKg, weight.absoluteMaxKg];
    if (orderedWeights.some(value => !Number.isFinite(value) || value <= 0)) {
      throw new Error(`CROP_CONFIG_INVALID_WEIGHT: ${id}`);
    }
    if (!(orderedWeights[0] <= orderedWeights[1] && orderedWeights[1] <= orderedWeights[2] && orderedWeights[2] <= orderedWeights[3])) {
      throw new Error(`CROP_CONFIG_WEIGHT_ORDER: ${id}`);
    }
    if (!Number.isFinite(weight.coinPerKg) || weight.coinPerKg <= 0) {
      throw new Error(`CROP_CONFIG_INVALID_PRICE_PER_KG: ${id}`);
    }
    if (!Number.isFinite(weight.maxChance) || weight.maxChance < 0 || weight.maxChance > 1) {
      throw new Error(`CROP_CONFIG_INVALID_MAX_CHANCE: ${id}`);
    }
    if (!Number.isSafeInteger(weight.maxHarvests) || weight.maxHarvests < 1) {
      throw new Error(`CROP_CONFIG_INVALID_MAX_HARVESTS: ${id}`);
    }

    if (crop.shop) {
      const itemId = String(crop.shop.itemId || "").trim();
      if (!itemId || shopItemIds.has(itemId)) {
        throw new Error(`CROP_CONFIG_DUPLICATE_SHOP_ITEM: ${itemId || id}`);
      }
      shopItemIds.add(itemId);
      if (!Number.isFinite(crop.shop.price) || crop.shop.price < 0 || !Number.isSafeInteger(crop.shop.qty) || crop.shop.qty < 1) {
        throw new Error(`CROP_CONFIG_INVALID_SHOP_ITEM: ${id}`);
      }
    }
  }
}

validateCropRegistry(CROPS);

const BY_ID = new Map();
for (const crop of CROPS) {
  BY_ID.set(crop.id, crop);
  for (const alias of crop.aliases || []) BY_ID.set(alias, crop);
}

function resolveCropId(value) {
  const key = String(value || "").trim().toLowerCase();
  return BY_ID.get(key)?.id || null;
}

function getCrop(value) {
  const key = String(value || "").trim().toLowerCase();
  return BY_ID.get(key) || null;
}

function publicPlants() {
  return CROPS.map(c => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    rarity: c.rarity,
    rarityKey: c.rarityKey,
    plantLimit: c.plantLimit,
    growMs: c.growMs,
    baseValue: c.baseValue,
    pricePerKg: c.weight.coinPerKg,
    maxWeightKg: c.weight.absoluteMaxKg,
    maxWeightChance: c.weight.maxChance,
    yieldMin: c.yield.min,
    yieldMax: c.yield.max,
    maxHarvests: c.weight.maxHarvests,
    harvestType: c.weight.type === "perennial" ? "multi" : "single",
    regrowMs: Math.max(0, Number(c.weight.cooldownMs || 0)),
    aliases: [...(c.aliases || [])]
  }));
}

function shopItems() {
  const out = {};
  for (const crop of CROPS) {
    if (!crop.shop) continue;
    out[crop.shop.itemId] = {
      ...crop.shop,
      seedId: crop.id,
      name: crop.name,
      icon: crop.icon
    };
  }
  return out;
}

function weightCrops() {
  const out = {};
  for (const crop of CROPS) {
    const weight = crop.weight;
    out[crop.id] = {
      type: weight.type,
      model: weight.model,
      coinPerKg: weight.coinPerKg,
      baseMinWeight: weight.normalMinKg,
      baseMaxWeight: weight.normalMaxKg,
      heavyMaxWeight: weight.heavyMaxKg,
      maxWeightCap: weight.absoluteMaxKg,
      maxWeightChance: weight.maxChance,
      yieldMin: crop.yield.min,
      yieldMax: crop.yield.max,
      maxFruits: crop.yield.max,
      maxHarvests: weight.maxHarvests,
      harvestMultipliers: [...weight.harvestMultipliers],
      cooldownMs: weight.cooldownMs,
      allowAtomic: Boolean(weight.allowAtomic)
    };
  }
  return out;
}

module.exports = {
  CROPS,
  getCrop,
  resolveCropId,
  publicPlants,
  shopItems,
  weightCrops
};
