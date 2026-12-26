const energyConfig = require("../config/energy");
const { getVIPState } = require("./vipSystem");

function getMaxEnergy(user) {
  const base = energyConfig.getMaxEnergy(user.level);
  const vip = getVIPState(user);
  return base + Number(vip.maxEnergyBonus || 0);
}

function getRegenInterval(user) {
  const vip = getVIPState(user);
  const multiplier = Number(vip.regenMultiplier || 1);

  return Math.max(
    10000,
    Math.floor(energyConfig.regenIntervalMs / multiplier)
  );
}

function ensureEnergy(user) {
  user.energy = Number(user.energy ?? getMaxEnergy(user));
  user.lastEnergyUpdate = Number(user.lastEnergyUpdate || Date.now());
}

function updateEnergy(user) {
  ensureEnergy(user);

  const now = Date.now();
  const max = getMaxEnergy(user);
  const interval = getRegenInterval(user);

  if (user.energy >= max) {
    user.energy = max;
    user.lastEnergyUpdate = now;
    return;
  }

  const elapsed = now - user.lastEnergyUpdate;
  if (elapsed < interval) return;

  const regen = Math.floor(elapsed / interval);

  user.energy = Math.min(max, user.energy + regen);
  user.lastEnergyUpdate += regen * interval;
}

function consumeEnergy(user, amount) {
  updateEnergy(user);

  const cost = Math.max(0, Math.floor(Number(amount || 0)));

  if (user.energy < cost) {
    return { ok: false, need: cost, current: user.energy };
  }

  user.energy -= cost;

  return { ok: true, remaining: user.energy };
}

function getEnergyState(user) {
  updateEnergy(user);

  const max = getMaxEnergy(user);
  const interval = getRegenInterval(user);

  return {
    energy: user.energy,
    maxEnergy: max,
    regenIntervalMs: interval,
    nextRegenInMs:
      user.energy >= max
        ? 0
        : Math.max(0, interval - (Date.now() - user.lastEnergyUpdate)),
    vip: getVIPState(user)
  };
}

module.exports = {
  updateEnergy,
  consumeEnergy,
  getEnergyState
};
