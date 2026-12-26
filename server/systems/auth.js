"use strict";
const jwt = require("jsonwebtoken");
const { readDB, writeDB } = require("./db");
const { ensureUserState } = require("./user");

function jwtSecret() {
  const secret = String(process.env.JWT_SECRET || "");
  if (secret.length >= 24) return secret;
  
  throw new Error("JWT_SECRET_MISSING_OR_TOO_SHORT");
}

function createToken(user) {
  const payload = {
    id: String(user.id),
    telegramId: String(user.telegramId || user.id)
  };
  return jwt.sign(payload, jwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || "24h",
    issuer: "bloom-garden",
    audience: "bloom-game"
  });
}

function authMiddleware(req, res, next) {
  const header = String(req.headers.authorization || "");
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return res.status(401).json({ error: "UNAUTHORIZED" });

  try {
    const payload = jwt.verify(match[1], jwtSecret(), {
      issuer: "bloom-garden",
      audience: "bloom-game"
    });
    if (!payload?.id) throw new Error("INVALID_TOKEN_PAYLOAD");
    req.user = { id: String(payload.id), telegramId: String(payload.telegramId || payload.id) };
    return next();
  } catch {
    return res.status(401).json({ error: "UNAUTHORIZED" });
  }
}

function createDefaultUser({ id, telegramId, username }) {
  return ensureUserState({
    id: String(id),
    telegramId: String(telegramId || id),
    username: username || "",
    createdAt: Date.now(),
    earnedCoins: 300,
    paidGems: 0,
    rewardVND: 0,
    uBalance: 0,
    adTickets: 0,
    level: 1,
    xp: 0,
    totalXp: 0,
    energy: 105,
    lastEnergyUpdate: Date.now(),
    exchangeToday: 0,
    lastExchangeDate: "",
    inventory: { seeds: { grass: 5, carrot: 3 } },
    garden: [],
    pets: [],
    activePets: [],
    gears: {},
    boosts: {},
    riskScore: 0,
    vip: { tier: null, expiresAt: 0 }
  });
}

function devLogin() {
  const db = readDB();
  const id = "dev_user";
  if (!db.users[id]) {
    db.users[id] = createDefaultUser({ id, telegramId: id, username: "dev" });
    db.users[id].level = 10;
    writeDB(db);
  }
  return ensureUserState(db.users[id]);
}

module.exports = { createToken, authMiddleware, createDefaultUser, devLogin, jwtSecret };
