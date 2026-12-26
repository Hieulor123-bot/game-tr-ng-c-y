"use strict";

// Plot mutations now increase the visible item weight instead of secretly
// multiplying the sell price. The server clamps old save-data multipliers.
module.exports = [
  { id: "wet", name: "Wet", icon: "💧", weightBonusRatio: 0.05, multiplier: 1.05, chance: 0.12 },
  { id: "windy", name: "Windy", icon: "🌪️", weightBonusRatio: 0.08, multiplier: 1.08, chance: 0.06 },
  { id: "blood_moon", name: "Blood Moon", icon: "🌕", weightBonusRatio: 0.12, multiplier: 1.12, chance: 0.03 },
  { id: "chocolate", name: "Chocolate", icon: "🍫", weightBonusRatio: 0.18, multiplier: 1.18, chance: 0.01 },
  { id: "lightning", name: "Lightning", icon: "⚡", weightBonusRatio: 0.25, multiplier: 1.25, chance: 0.003 }
];
