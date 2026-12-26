module.exports = {
  maxLevel: 100,
  withdrawUnlockLevel: 10,

  getXpNeed(level) {
    level = Math.max(1, Number(level || 1));
    return Math.floor(100 + Math.pow(level, 1.7) * 55);
  },

  plantXp: {
    grass: 5,
    carrot: 8,
    wheat: 10,
    corn: 14,
    cabbage: 20,
    tomato: 28,
    watermelon: 40,
    pineapple: 55,
    grape: 75,
    sunflower: 12,
    strawberry: 15,
    mushroom: 25,
    pumpkin: 45,
    crystal: 80,
    gold_tree: 140,
    star_tree: 220,
    dragon_tree: 350,
    galaxy: 500
  },

  rarityBonus: {
    Common: 1,
    Uncommon: 1.4,
    Rare: 2,
    Epic: 3,
    Legendary: 5,
    Mutant: 8
  }
};
