module.exports = {
  regenIntervalMs: 60 * 1000,

  getMaxEnergy(level) {
    level = Math.max(1, Number(level || 1));
    return 100 + level * 5;
  },

  plantCost: {
    grass: 2,
    carrot: 3,
    wheat: 4,
    corn: 6,
    cabbage: 8,
    tomato: 10,
    watermelon: 12,
    pineapple: 15,
    grape: 18,
    sunflower: 4,
    strawberry: 4,
    mushroom: 6,
    pumpkin: 8,
    crystal: 12,
    gold_tree: 15,
    star_tree: 20,
    dragon_tree: 30,
    galaxy: 40
  }
};
