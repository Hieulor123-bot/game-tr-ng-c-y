"use strict";
const express = require("express");
const crypto = require("crypto");
const router = express.Router();

const { readDB, withDBLock } = require("../systems/db");
const { getRate, updateRate } = require("../systems/rate");
const { makeId } = require("../systems/ids");
const { approveWithdraw, rejectWithdraw } = require("../systems/walletSystem");
const { ensureUserState, clampCurrency } = require("../systems/user");

function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}

function requireAdmin(req, res, next) {
  const expected = String(process.env.ADMIN_KEY || "");
  if (expected.length < 16) return res.status(503).json({ error: "ADMIN_KEY_NOT_SET" });
  if (!safeEqual(req.headers["x-admin-key"], expected)) {
    return res.status(403).json({ error: "ADMIN_FORBIDDEN" });
  }
  return next();
}

router.use(requireAdmin);
router.get("/metrics",(_req,res)=>res.json(require("../systems/metrics").summary(readDB())));

router.get("/withdraws", (req, res) => {
  const db = readDB();
  const status = String(req.query.status || "pending");
  const all = [
    ...(Array.isArray(db.withdraws) ? db.withdraws : []),
    ...(Array.isArray(db.withdrawArchive) ? db.withdrawArchive : [])
  ];
  return res.json({
    ok: true,
    withdraws: all
      .filter(item => status === "all" || item.status === status)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 500)
  });
});

router.post("/withdraws/:id/approve", async (req, res) => {
  const result = await withDBLock(async db =>
    approveWithdraw(db, req.params.id, "web_admin", req.body?.note)
  );
  return res.status(result.status).json(result.body);
});

router.post("/withdraws/:id/reject", async (req, res) => {
  const result = await withDBLock(async db =>
    rejectWithdraw(db, req.params.id, "web_admin", req.body?.note)
  );
  return res.status(result.status).json(result.body);
});

router.get("/topups", (req, res) => {
  const db = readDB();
  const status = String(req.query.status || "pending");
  return res.json({
    ok: true,
    topups: (db.topups || [])
      .filter(item => status === "all" || item.status === status)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 500)
  });
});

router.post("/topups/:id/approve", async (req, res) => {
  const result = await withDBLock(async db => {
    const topup = (db.topups || []).find(item => item.id === req.params.id);
    if (!topup) return { status: 404, body: { error: "TOPUP_NOT_FOUND" } };
    if (topup.status !== "pending") return { status: 409, body: { error: "TOPUP_NOT_PENDING" } };

    const user = db.users[topup.userId];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureUserState(user);
    user.paidGems = clampCurrency("paidGems", user.paidGems + Math.max(0, Math.floor(Number(topup.gemsWillReceive || 0))));
    topup.status = "approved";
    topup.adminNote = String(req.body?.note || "").slice(0, 500);
    topup.updatedAt = Date.now();

    db.transactions.push({
      id: makeId("tx"),
      userId: topup.userId,
      type: "TOPUP_APPROVED",
      detail: { topupId: topup.id, gems: topup.gemsWillReceive },
      createdAt: Date.now()
    });
    return { status: 200, body: { ok: true, topup } };
  });
  return res.status(result.status).json(result.body);
});

router.post("/topups/:id/reject", async (req, res) => {
  const result = await withDBLock(async db => {
    const topup = (db.topups || []).find(item => item.id === req.params.id);
    if (!topup) return { status: 404, body: { error: "TOPUP_NOT_FOUND" } };
    if (topup.status !== "pending") return { status: 409, body: { error: "TOPUP_NOT_PENDING" } };

    topup.status = "rejected";
    topup.adminNote = String(req.body?.note || "").slice(0, 500);
    topup.updatedAt = Date.now();
    db.transactions.push({
      id: makeId("tx"),
      userId: topup.userId,
      type: "TOPUP_REJECTED",
      detail: { topupId: topup.id },
      createdAt: Date.now()
    });
    return { status: 200, body: { ok: true, topup } };
  });
  return res.status(result.status).json(result.body);
});

router.get("/users", (req, res) => {
  const db = readDB();
  const users = Object.values(db.users || {}).map(user => ({
    id: user.id,
    telegramId: user.telegramId,
    username: user.username,
    earnedCoins: Number(user.earnedCoins || 0),
    paidGems: Number(user.paidGems || 0),
    rewardVND: Number(user.rewardVND || 0),
    level: Number(user.level || 1),
    riskScore: Number(user.riskScore || 0),
    createdAt: Number(user.createdAt || 0)
  }));
  return res.json({ ok: true, users });
});

router.get("/rate", (req, res) => res.json({ ok: true, rate: getRate() }));
router.post("/rate/update", async (req, res) => {
  const rate = await updateRate();
  return res.json({ ok: true, rate });
});

module.exports = router;
