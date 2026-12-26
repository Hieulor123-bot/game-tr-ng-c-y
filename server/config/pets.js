module.exports = {
  maxActivePets: 3,
  maxTotalMultiplier: 50,

  pets: [
    { id: "bee", name: "Honey Bee", icon: "🐝", rarity: "Common", type: "value_boost", multiplier: 2, chance: 0.10, cooldownMinutes: 15 },
    { id: "cat", name: "Lucky Cat", icon: "🐱", rarity: "Rare", type: "value_boost", multiplier: 3, chance: 0.05, cooldownMinutes: 20 },
    { id: "dragon", name: "Baby Dragon", icon: "🐉", rarity: "Legendary", type: "value_boost", multiplier: 5, chance: 0.01, cooldownMinutes: 30 },
    { id: "mutant_fox", name: "Mutant Fox", icon: "🦊", rarity: "Mutant", type: "mutate_random_fruit", mutationMultiplier: 3, chanceMin: 0.05, chanceMax: 0.10, cooldownMinMinutes: 25, cooldownMaxMinutes: 30 }
  ]
};
