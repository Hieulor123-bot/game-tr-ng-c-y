"use strict";
module.exports = {
  crops: require("./crops").weightCrops(),
  fruitMutation: {
    fertilizerBoostChance: 0.10,
    maxTotalMutationChance: 0.15,
    mutations: {
      gigantism: { id: "gigantism", label: "Gigantism", icon: "🟢", chance: 0.025, minMul: 2, maxMul: 5 },
      titan: { id: "titan", label: "Titan Cell", icon: "🔵", chance: 0.005, minMul: 8, maxMul: 15 },
      atomic: { id: "atomic", label: "Atomic Boom", icon: "☢️", chance: 0.0005, fixedMin: 20, fixedMax: 50, onlyIfAllowAtomic: true }
    }
  }
};
