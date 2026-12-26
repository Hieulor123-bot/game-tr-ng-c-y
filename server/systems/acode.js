"use strict";
const ACODES = require("../config/acodes");
const { withDBLock } = require("./db");
const { ensureUserState, clampCurrency, creditEarnedCoins } = require("./user");
const { resolveCropId } = require("../config/crops");
const { makeId } = require("./ids");

async function redeemAcode(userId, codeRaw, actionId = null) {
  const code = String(codeRaw || "").trim().toUpperCase().slice(0, 64);
  const acode = ACODES[code];
  if (!acode) return { status: 400, body: { ok: false, error: "ACODE_NOT_FOUND", message: "Code không tồn tại." } };

  const expiresAt = new Date(acode.expiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return { status: 400, body: { ok: false, error: "ACODE_EXPIRED", message: "Code đã hết hạn." } };
  }

  return withDBLock(async db => {
    db.usedCodes = db.usedCodes && typeof db.usedCodes === "object" ? db.usedCodes : {};
    db.usedCodes[userId] = Array.isArray(db.usedCodes[userId]) ? db.usedCodes[userId] : [];
    if (db.usedCodes[userId].includes(code)) {
      return { status: 409, body: { ok: false, error: "ACODE_ALREADY_USED", message: "Code đã dùng rồi." } };
    }

    const user = db.users[userId];
    if (!user) return { status: 404, body: { ok: false, error: "USER_NOT_FOUND", message: "Không tìm thấy tài khoản." } };
    ensureUserState(user);
    const rewards = acode.rewards || {};

    creditEarnedCoins(user, rewards.earnedCoins);
    user.paidGems = clampCurrency("paidGems", user.paidGems + Math.max(0, Math.floor(Number(rewards.paidGems || 0))));
    user.adTickets = clampCurrency("adTickets", user.adTickets + Math.max(0, Math.floor(Number(rewards.adTickets || 0))));

    for (const [rawSeed, rawCount] of Object.entries(rewards.seeds || {})) {
      const seed = resolveCropId(rawSeed);
      const count = Math.max(0, Math.floor(Number(rawCount || 0)));
      if (!seed || count < 1) continue;
      user.inventory.seeds[seed] = Math.min(1_000_000, Number(user.inventory.seeds[seed] || 0) + count);
    }

    db.usedCodes[userId].push(code);
    db.transactions.push({
      id: makeId("tx"),
      ...(actionId ? { actionId } : {}),
      userId,
      type: "ACODE_REDEEM",
      detail: { code, rewards },
      createdAt: Date.now()
    });

    return { status: 200, body: { ok: true, rewards, user } };
  });
}

module.exports = { redeemAcode };
