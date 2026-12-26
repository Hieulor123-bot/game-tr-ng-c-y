module.exports = {
  fertilizer: {
    id: "mutation_fertilizer_10m",
    name: "Phân Bón Thần Kỳ",
    priceGems: 15,
    durationMs: 10 * 60 * 1000,
    boostChance: 0.10,
    maxTotalChance: 0.18
  },

  mutations: {
    wet: {
      id: "wet",
      name: "Wet",
      icon: "💧",
      multiplier: 1.5,
      baseChance: 0.10
    },
    windy: {
      id: "windy",
      name: "Windy",
      icon: "🌀",
      multiplier: 2.0,
      baseChance: 0.05
    },
    neon: {
      id: "neon",
      name: "Neon",
      icon: "🌈",
      multiplier: 3.0,
      baseChance: 0.02
    },
    rainbow: {
      id: "rainbow",
      name: "Rainbow",
      icon: "✨",
      multiplier: 5.0,
      baseChance: 0.005
    }
  }
};
