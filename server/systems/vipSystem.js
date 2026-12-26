const vipConfig = require("../config/vip");

function ensureVIP(user) {
  user.vip = user.vip || { tier: null, expiresAt: 0 };
}

function isVIPActive(user) {
  ensureVIP(user);
  return user.vip.tier && Number(user.vip.expiresAt || 0) > Date.now();
}

function getVIPTier(user) {
  if (!isVIPActive(user)) return null;
  return vipConfig.tiers[user.vip.tier] || null;
}

function getVIPState(user) {
  ensureVIP(user);

  const tier = getVIPTier(user);

  return {
    active: Boolean(tier),
    tierId: tier?.id || null,
    name: tier?.name || "Free",
    expiresAt: tier ? user.vip.expiresAt : 0,
    maxEnergyBonus: tier?.maxEnergyBonus || 0,
    regenMultiplier: tier?.regenMultiplier || 1
  };
}

function buyVIP(user, tierId) {
  ensureVIP(user);

  const tier = vipConfig.tiers[tierId];

  if (!tier) return { ok: false, error: "VIP_TIER_NOT_FOUND" };

  user.paidGems = Number(user.paidGems || 0);

  if (user.paidGems < tier.priceGems) {
    return { ok: false, error: "NOT_ENOUGH_GEMS", needGems: tier.priceGems };
  }

  user.paidGems -= tier.priceGems;

  const now = Date.now();
  const durationMs = tier.durationDays * 24 * 60 * 60 * 1000;

  const base =
    user.vip.tier === tierId && Number(user.vip.expiresAt || 0) > now
      ? Number(user.vip.expiresAt)
      : now;

  user.vip = {
    tier: tierId,
    expiresAt: base + durationMs,
    boughtAt: now
  };

  return {
    ok: true,
    vip: getVIPState(user),
    paidGems: user.paidGems
  };
}

module.exports = {
  getVIPState,
  buyVIP
};
