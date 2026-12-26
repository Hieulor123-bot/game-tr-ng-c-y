"use strict";

const ROTATION_MS = 5 * 60 * 1000;

function entry(chance, minStock, maxStock = minStock) {
  return Object.freeze({
    chance: Math.max(0, Math.min(1, Number(chance || 0))),
    minStock: Math.max(0, Math.floor(Number(minStock || 0))),
    maxStock: Math.max(0, Math.floor(Number(maxStock ?? minStock ?? 0)))
  });
}

/**
 * Tỉ lệ xuất hiện được roll đúng một lần cho mỗi đợt 5 phút.
 * Stock là giới hạn mua cá nhân trong đợt, không phải kho chung toàn server.
 */
const SEED_ROTATION = Object.freeze({
  carrot_seed_pack: entry(1.00, 24, 40),
  wheat_seed_pack: entry(0.65, 14, 26),
  corn_seed_pack: entry(0.50, 10, 18),
  cabbage_seed_pack: entry(0.35, 6, 12),
  tomato_seed_pack: entry(0.20, 3, 7),
  watermelon_seed_pack: entry(0.10, 2, 4),
  pineapple_seed_pack: entry(0.03, 1, 2),
  grape_seed_pack: entry(0.015, 1, 1),
  galaxy_seed_pack: entry(0.009, 1, 1)
});

const GEAR_ROTATION = Object.freeze({
  heavy_water_can: entry(0.75, 2, 5),
  mutation_fertilizer_10m: entry(0.55, 1, 3),
  lucky_picker: entry(0.35, 1, 1),
  growth_sprinkler: entry(0.25, 1, 1),
  atomic_lens: entry(0.15, 1, 1)
});

module.exports = {
  ROTATION_MS,
  SEED_ROTATION,
  GEAR_ROTATION
};
