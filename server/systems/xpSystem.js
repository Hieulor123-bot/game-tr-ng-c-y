const levels = require("../config/levels");

function ensureXP(user) {
  user.level = Number(user.level || 1);
  user.xp = Number(user.xp || 0);
  user.totalXp = Number(user.totalXp || 0);
}

function addXP(user, amount) {
  ensureXP(user);

  const xpGain = Math.max(0, Math.floor(Number(amount || 0)));
  user.xp += xpGain;
  user.totalXp += xpGain;

  let leveledUp = false;
  let levelsGained = 0;

  while (user.level < levels.maxLevel) {
    const need = levels.getXpNeed(user.level);
    if (user.xp < need) break;

    user.xp -= need;
    user.level += 1;
    levelsGained += 1;
    leveledUp = true;
  }

  return {
    xpGain,
    leveledUp,
    levelsGained,
    level: user.level,
    xp: user.xp,
    totalXp: user.totalXp,
    xpNeed: levels.getXpNeed(user.level)
  };
}

function getPlantXP(plant) {
  if (!plant) return 0;

  const base = levels.plantXp[plant.id] || 5;
  const bonus = levels.rarityBonus[plant.rarity] || 1;

  return Math.floor(base * bonus);
}

function getFruitXP(plant, fruitCount = 1) {
  const maxFruits = Math.max(1, Math.floor(Number(plant?.weight?.maxFruits || 1)));
  const count = Math.max(0, Math.floor(Number(fruitCount || 0)));
  if (!plant || count < 1) return 0;
  return Math.max(1, Math.ceil(getPlantXP(plant) / maxFruits)) * count;
}

function getXPState(user) {
  ensureXP(user);

  const need = levels.getXpNeed(user.level);

  return {
    level: user.level,
    xp: user.xp,
    totalXp: user.totalXp,
    xpNeed: need,
    progress: Math.min(1, user.xp / need),
    withdrawUnlocked: user.level >= levels.withdrawUnlockLevel,
    withdrawUnlockLevel: levels.withdrawUnlockLevel
  };
}

module.exports = {
  addXP,
  getPlantXP,
  getFruitXP,
  getXPState
};
