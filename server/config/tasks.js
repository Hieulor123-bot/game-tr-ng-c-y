"use strict";
module.exports = [
  { id: "water", text: "Tưới Heavy Water cho quả", need: 1, reward: 5000, types: ["GEAR_HEAVY_WATER_APPLY"] },
  { id: "plant", text: "Gieo hạt giống", need: 5, reward: 5000, types: ["PLANT_SEED"] },
  { id: "harvest", text: "Thu hoạch nông sản", need: 3, reward: 6000, types: ["HARVEST", "HARVEST_FRUIT"] },
  { id: "buy", text: "Mua hạt giống", need: 1, reward: 3000, types: ["SHOP_BUY_SEED"] },
  { id: "exchange", text: "Quy đổi Xu", need: 1, reward: 6000, types: ["EXCHANGE_EARNED_TO_REWARD"] }
];
