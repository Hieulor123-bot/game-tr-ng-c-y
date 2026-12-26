const GEAR_SHOP = {
  heavy_water_can: {
    id: "heavy_water_can",
    name: "Bình Tưới Siêu Tăng Trọng",
    icon: "🧪",
    type: "consumable",
    priceGems: 15,
    effect: "+12% cân nặng hiện tại, tối đa 3 lần và không chạm mốc MAX",
    maxUsePerFruit: 3,
    weightBonusRatio: 0.12
  },

  atomic_lens: {
    id: "atomic_lens",
    name: "Kính Phóng To Nguyên Tử",
    icon: "🔎",
    type: "permanent",
    maxLevel: 5,
    prices: [50, 80, 120, 180, 260],
    levels: {
      1: { x3Chance: 0.10 },
      2: { x3Chance: 0.12 },
      3: { x3Chance: 0.14 },
      4: { x3Chance: 0.16 },
      5: { x3Chance: 0.18 }
    }
  },

  lucky_picker: {
    id: "lucky_picker",
    name: "Găng Tay May Mắn",
    icon: "🧤",
    type: "permanent",
    maxLevel: 3,
    prices: [30, 70, 130],
    levels: {
      1: { weightFloorRatio: 0.10 },
      2: { weightFloorRatio: 0.18 },
      3: { weightFloorRatio: 0.25 }
    }
  },

  growth_sprinkler: {
    id: "growth_sprinkler",
    name: "Vòi Phun Tăng Trưởng",
    icon: "💦",
    type: "permanent",
    maxLevel: 3,
    prices: [40, 90, 160],
    effect: "Giảm thời gian lớn của cây",
    levels: {
      1: { growTimeReduction: 0.10 },
      2: { growTimeReduction: 0.20 },
      3: { growTimeReduction: 0.30 }
    }
  }
};

const { getCrop } = require("./crops");

const MAX_WEIGHT_CAP = Object.fromEntries(
  require("./crops").CROPS.map(c => [c.id, Number(c.weight.capKg)])
);
MAX_WEIGHT_CAP.default = 12;

function getGearLevel(user, gearId) {
  user.gears = user.gears || {};
  return Math.max(0, Math.floor(Number(user.gears[gearId] || 0)));
}

function getNextGearPrice(gearId, currentLevel = 0) {
  const item = GEAR_SHOP[gearId];
  if (!item) return null;

  if (item.type === "consumable") return item.priceGems;

  const lv = Math.max(0, Math.floor(Number(currentLevel || 0)));
  if (lv >= item.maxLevel) return null;

  return item.prices[lv] || null;
}

function isGearMaxed(gearId, currentLevel = 0) {
  const item = GEAR_SHOP[gearId];
  if (!item || item.type !== "permanent") return false;

  return Number(currentLevel || 0) >= Number(item.maxLevel || 1);
}

function getWeightCap(seedType) {
  const crop = getCrop(seedType);
  return Number(crop?.weight?.capKg || MAX_WEIGHT_CAP.default);
}

function roundKg(v) {
  return Math.round(Number(v || 0) * 100) / 100;
}

function applyLuckyPickerWeight(user, seedType, weightKg) {
  const lv = getGearLevel(user, "lucky_picker");
  const item = GEAR_SHOP.lucky_picker;
  const cfg = item.levels[lv];
  const crop = getCrop(seedType);

  if (!cfg || !crop) return roundKg(weightKg);

  const normalMin = Number(crop.weight.normalMinKg || crop.weight.minKg || 0.01);
  const normalMax = Math.max(normalMin, Number(crop.weight.normalMaxKg || crop.weight.maxKg || normalMin));
  const floor = normalMin + (normalMax - normalMin) * Number(cfg.weightFloorRatio || 0);
  const nonJackpotCap = Math.max(0.01, Number(crop.weight.absoluteMaxKg || crop.weight.capKg) - 0.01);
  return roundKg(Math.min(nonJackpotCap, Math.max(Number(weightKg || 0), floor)));
}

function getGrowthReduction(user) {
  const lv = getGearLevel(user, "growth_sprinkler");
  const cfg = GEAR_SHOP.growth_sprinkler.levels[lv];
  return {
    level: lv,
    reduction: Math.max(0, Math.min(0.75, Number(cfg?.growTimeReduction || 0)))
  };
}

function applyAtomicLensWeight(user, seedType, weightKg, rng = Math.random) {
  const lv = getGearLevel(user, "atomic_lens");
  const item = GEAR_SHOP.atomic_lens;
  const cfg = item.levels[lv];

  if (!cfg) {
    return {
      weightKg: roundKg(weightKg),
      triggered: false,
      chance: 0,
      level: lv
    };
  }

  const chance = Number(cfg.x3Chance || 0);
  const triggered = rng() < chance;
  const crop = getCrop(seedType);
  const cap = crop
    ? Math.max(0.01, Number(crop.weight.absoluteMaxKg || crop.weight.capKg) - 0.01)
    : Math.max(0.01, getWeightCap(seedType) - 0.01);

  return {
    weightKg: roundKg(triggered ? Math.min(cap, Number(weightKg || 0) * 3) : weightKg),
    triggered,
    chance,
    level: lv
  };
}

module.exports = {
  GEAR_SHOP,
  MAX_WEIGHT_CAP,
  getGearLevel,
  getNextGearPrice,
  isGearMaxed,
  getWeightCap,
  roundKg,
  applyLuckyPickerWeight,
  applyAtomicLensWeight,
  getGrowthReduction
};
