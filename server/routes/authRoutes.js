"use strict";
const express = require("express");
const router = express.Router();

const { createToken, devLogin, createDefaultUser, authMiddleware } = require("../systems/auth");
const { verifyTelegramInitData } = require("../systems/telegramAuth");
const { withDBLock } = require("../systems/db");
const { ensureUserState } = require("../systems/user");

router.post("/", async (req, res) => {
  try {
    if (process.env.DEV_AUTH === "true") {
      const user = devLogin();
      return res.json({ ok: true, token: createToken(user), user });
    }

    const initData = typeof req.body?.initData === "string" ? req.body.initData : "";
    const tgUser = verifyTelegramInitData(initData, process.env.BOT_TOKEN);
    if (!tgUser) return res.status(401).json({ error: "INVALID_TELEGRAM_INIT_DATA" });

    const user = await withDBLock(async db => {
      const telegramId = String(tgUser.id);
      if (!db.users[telegramId]) {
        db.users[telegramId] = createDefaultUser({
          id: telegramId,
          telegramId,
          username: tgUser.username || tgUser.first_name || ""
        });
      }
      const existing = ensureUserState(db.users[telegramId]);
      existing.username = String(tgUser.username || tgUser.first_name || existing.username || "").slice(0, 80);
      existing.lastLoginAt = Date.now();
      return existing;
    });

    return res.json({ ok: true, token: createToken(user), user });
  } catch (err) {
    console.error("AUTH_ERROR:", err.message);
    return res.status(500).json({ error: "AUTH_FAILED" });
  }
});

router.post("/refresh", authMiddleware, async (req, res) => {
  const user = await withDBLock(async db => {
    const found = db.users[req.user.id];
    return found ? ensureUserState(found) : null;
  });
  if (!user) return res.status(404).json({ error: "USER_NOT_FOUND" });
  return res.json({ ok: true, token: createToken(user) });
});

module.exports = router;
