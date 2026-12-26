"use strict";
const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { getRate } = require("../systems/rate");
const { makeId } = require("../systems/ids");
const { sendWithdrawToAdmin } = require("../systems/telegramNotify");
const { clampCurrency } = require("../systems/user");
const {
  ensureWallet,
  getEconomyPolicy,
  createWithdrawRequest,
  publicWallet
} = require("../systems/walletSystem");

const exchange = require("../config/exchange");

router.get("/", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureWallet(user);
    return {
      status: 200,
      body: { ok: true, wallet: publicWallet(user), rate: getRate(), policy: getEconomyPolicy() }
    };
  });
  return res.status(result.status).json(result.body);
});

router.post("/exchange", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureWallet(user);

    const policy = getEconomyPolicy();
    const times = Number(req.body.times ?? 1);
    if (!Number.isSafeInteger(times) || times < 1) {
      return { status: 400, body: { error: "INVALID_EXCHANGE_TIMES" } };
    }
    if (times > policy.maxExchangePerRequest) {
      return { status: 400, body: { error: "MAX_EXCHANGE_PER_REQUEST", max: policy.maxExchangePerRequest } };
    }
    if (user.exchangeToday + times > policy.maxExchangePerDay) {
      return { status: 400, body: { error: "DAILY_EXCHANGE_LIMIT_EXCEEDED", maxPerDay: policy.maxExchangePerDay } };
    }

    const coinNeed = Number(exchange.coinPer001U || 3_000_000_000) * times;
    if (!Number.isSafeInteger(coinNeed) || coinNeed < 1) {
      return { status: 500, body: { error: "EXCHANGE_CONFIG_ERROR" } };
    }
    if (user.earnedCoins < coinNeed) {
      return { status: 400, body: { error: "NOT_ENOUGH_EARNED_COINS", need: coinNeed } };
    }

    const ticketNeed = policy.adTicketPerExchange * times;
    if (policy.exchangeNeedAdTicket && user.adTickets < ticketNeed) {
      return { status: 400, body: { error: "NOT_ENOUGH_AD_TICKETS", need: ticketNeed } };
    }

    const rate = getRate();
    const vndGain = Math.max(0, Math.floor(Number(rate.vndPer001U || 260) * times));
    const uGain = 0.01 * times;

    user.earnedCoins -= coinNeed;
    user.rewardVND = clampCurrency("rewardVND", user.rewardVND + vndGain);
    user.uBalance = Number(user.uBalance || 0) + uGain;
    user.exchangeToday += times;
    if (policy.exchangeNeedAdTicket) user.adTickets -= ticketNeed;

    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "EXCHANGE_EARNED_TO_REWARD",
      detail: { times, coinNeed, ticketNeed, vndGain, rateUsed: rate.vndPer001U },
      createdAt: Date.now()
    });

    const wallet = publicWallet(user);
    return {
      status: 200,
      body: {
        ok: true,
        message: `Đã đổi thành công ${vndGain.toLocaleString("vi-VN")}đ VNĐ thưởng.`,
        vndGain,
        wallet,
        ...wallet
      }
    };
  });
  return res.status(result.status).json(result.body);
});

router.post("/withdraw-request", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    return createWithdrawRequest({
      db,
      user,
      amountVND: req.body.amountVND,
      method: req.body.method,
      accountInfo: req.body.accountInfo,
      source: "web",
      actionId: req.actionId
    });
  });

  if (result.status === 200 && result.body?.withdraw) {
    setImmediate(() => {
      Promise.resolve(sendWithdrawToAdmin(result.body.withdraw)).catch(err => {
        console.error("SEND_WITHDRAW_TO_ADMIN_FAILED:", err.message);
      });
    });
  }
  return res.status(result.status).json(result.body);
});

router.post("/topup-request", authMiddleware, antiDupe, (req, res) => {
  return res.status(400).json({
    error: "TOPUP_DISABLED_USE_TELEGRAM_STARS",
    message: "Gem chỉ nạp bằng Telegram Stars."
  });
});

router.get("/history", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const userId = req.user.id;
    const withdraws = [
      ...(Array.isArray(db.withdraws) ? db.withdraws : []),
      ...(Array.isArray(db.withdrawArchive) ? db.withdrawArchive : [])
    ]
      .filter(item => item.userId === userId)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 30);

    return {
      status: 200,
      body: {
        ok: true,
        withdraws,
        topups: (db.topups || []).filter(item => item.userId === userId).slice(-30).reverse(),
        transactions: (db.transactions || []).filter(item => item.userId === userId).slice(-50).reverse()
      }
    };
  });
  return res.status(result.status).json(result.body);
});

module.exports = router;
