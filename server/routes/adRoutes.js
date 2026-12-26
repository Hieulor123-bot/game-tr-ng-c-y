"use strict";
const express = require("express");
const crypto = require("crypto");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { ensureUserState, clampCurrency } = require("../systems/user");
const { makeId } = require("../systems/ids");
const ads = require("../config/ads");

function todayVN() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function providerSecret() {
  return String(process.env.AD_PROVIDER_SECRET || "");
}

router.get("/config", authMiddleware, (req, res) => {
  return res.json({
    ok: true,
    providerConfigured: providerSecret().length >= 24,
    ticketPerAd: ads.ticketPerAd,
    cooldownMs: ads.cooldownMs,
    maxAdsPerDay: ads.maxAdsPerDay
  });
});

/**
 * Callback server-to-server từ ad provider.
 * Provider gửi x-ad-provider-secret và eventId duy nhất sau khi quảng cáo hoàn tất.
 */
router.post("/provider-callback", async (req, res) => {
  const secret = providerSecret();
  if (secret.length < 24) return res.status(503).json({ error: "AD_PROVIDER_NOT_CONFIGURED" });
  if (!safeEqual(req.headers["x-ad-provider-secret"], secret)) {
    return res.status(403).json({ error: "AD_PROVIDER_FORBIDDEN" });
  }

  const userId = String(req.body.userId || "").trim();
  const eventId = String(req.body.eventId || "").trim();
  const provider = String(req.body.provider || "generic").trim().slice(0, 40);
  if (!userId || !/^[A-Za-z0-9._:-]{5,100}$/.test(eventId)) {
    return res.status(400).json({ error: "INVALID_AD_EVENT" });
  }

  const result = await withDBLock(async db => {
    if (!db.users[userId]) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    const existing = db.adRewardEvents[eventId];
    if (existing) {
      const same = existing.userId === userId;
      return { status: same ? 200 : 409, body: same ? { ok: true, duplicate: true } : { error: "AD_EVENT_CONFLICT" } };
    }

    db.adRewardEvents[eventId] = {
      eventId,
      userId,
      provider,
      status: "verified",
      verifiedAt: Date.now(),
      providerPayloadId: String(req.body.providerPayloadId || "").slice(0, 160)
    };
    return { status: 200, body: { ok: true, eventId } };
  });

  return res.status(result.status).json(result.body);
});

router.post("/claim-ticket", authMiddleware, antiDupe, async (req, res) => {
  const eventId = String(req.body.eventId || "").trim();
  if (!eventId) return res.status(400).json({ error: "AD_EVENT_ID_REQUIRED" });

  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureUserState(user);

    const event = db.adRewardEvents[eventId];
    if (!event || event.status !== "verified") {
      user.failedAdVerify = Number(user.failedAdVerify || 0) + 1;
      return { status: 403, body: { error: "AD_EVENT_NOT_VERIFIED" } };
    }
    if (event.userId !== user.id) return { status: 403, body: { error: "AD_EVENT_USER_MISMATCH" } };

    const today = todayVN();
    if (user.lastAdDate !== today) {
      user.lastAdDate = today;
      user.adsWatchedToday = 0;
    }

    user.adsWatchedToday = Number(user.adsWatchedToday || 0);
    user.lastAdClaimAt = Number(user.lastAdClaimAt || 0);
    const elapsed = Date.now() - user.lastAdClaimAt;
    if (elapsed < ads.cooldownMs) {
      return { status: 429, body: { error: "AD_CLAIM_COOLDOWN", waitMs: ads.cooldownMs - elapsed } };
    }
    if (user.adsWatchedToday >= ads.maxAdsPerDay) {
      return { status: 400, body: { error: "DAILY_AD_LIMIT", maxAdsPerDay: ads.maxAdsPerDay } };
    }

    user.adTickets = clampCurrency("adTickets", user.adTickets + Number(ads.ticketPerAd || 1));
    user.adsWatchedToday += 1;
    user.lastAdClaimAt = Date.now();
    event.status = "claimed";
    event.claimedAt = Date.now();
    event.actionId = req.actionId;

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "AD_WATCH_REWARD",
      detail: { eventId, ticketGain: ads.ticketPerAd, adsWatchedToday: user.adsWatchedToday },
      createdAt: Date.now()
    });

    return {
      status: 200,
      body: { ok: true, adTickets: user.adTickets, adsWatchedToday: user.adsWatchedToday }
    };
  });

  return res.status(result.status).json(result.body);
});

module.exports = router;
