"use strict";

const economy = require("../config/economy");
const exchange = require("../config/exchange");
const { calculateRisk } = require("./antiDupe");
const { ensureUserState, clampCurrency } = require("./user");
const { makeId } = require("./ids");

function todayVN(timestamp = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(timestamp));
}

function getAccountAgeHours(user) {
  const createdAt = Number(user?.createdAt || 0);
  if (!Number.isFinite(createdAt) || createdAt <= 0) return 0;
  return Math.max(0, (Date.now() - createdAt) / 3_600_000);
}

function getEconomyPolicy() {
  return {
    minWithdrawVND: Math.max(1, Math.floor(Number(economy.minWithdrawVND || 52_000))),
    minWithdrawLevel: Math.max(1, Math.floor(Number(economy.minWithdrawLevel || 10))),
    minAccountAgeHours: Math.max(0, Number(economy.minAccountAgeHours || 0)),
    maxWithdrawPerDayVND: Math.max(1, Math.floor(Number(economy.maxWithdrawPerDayVND || 500_000))),
    withdrawStepVND: Math.max(1, Math.floor(Number(economy.withdrawStepVND || 5_000))),
    withdrawProcessingEta: String(economy.withdrawProcessingEta || "24-72h").slice(0, 32),
    maxExchangePerRequest: Math.max(1, Math.floor(Number(economy.maxExchangePerRequest || 5))),
    maxExchangePerDay: Math.max(1, Math.floor(Number(economy.maxExchangePerDay || 20))),
    exchangeNeedAdTicket: economy.exchangeNeedAdTicket !== false,
    adTicketPerExchange: Math.max(0, Math.floor(Number(economy.adTicketPerExchange || 1))),
    coinPerExchange: Math.max(1, Math.floor(Number(exchange.coinPer001U || 3_000_000_000))),
    fees: {
      minWithdrawFee: Math.max(0, Math.floor(Number(economy.fees?.minWithdrawFee || 0))),
      withdrawFeeRate: Math.max(0, Number(economy.fees?.withdrawFeeRate || 0))
    }
  };
}

function ensureWallet(user) {
  ensureUserState(user);
  const today = todayVN();
  if (user.lastExchangeDate !== today) {
    user.exchangeToday = 0;
    user.lastExchangeDate = today;
  }
  user.exchangeToday = Math.max(0, Math.floor(Number(user.exchangeToday || 0)));
  return user;
}

function normalizeWithdrawAmount(amountVND, policy = getEconomyPolicy()) {
  const raw = Number(amountVND);
  if (!Number.isSafeInteger(raw) || raw <= 0) {
    return { ok: false, requested: raw, amountVND: 0, rounded: false };
  }
  const step = Math.max(1, Math.floor(Number(policy.withdrawStepVND || 5_000)));
  const normalized = Math.floor(raw / step) * step;
  return {
    ok: normalized > 0,
    requested: raw,
    amountVND: normalized,
    rounded: normalized !== raw,
    step
  };
}

function getWithdrawUsedToday(db, userId, timestamp = Date.now()) {
  const day = todayVN(timestamp);
  const all = [
    ...(Array.isArray(db?.withdraws) ? db.withdraws : []),
    ...(Array.isArray(db?.withdrawArchive) ? db.withdrawArchive : [])
  ];
  const seen = new Set();
  return all.reduce((sum, item) => {
    const identity = String(item?.id || item?.orderCode || "");
    if (identity && seen.has(identity)) return sum;
    if (identity) seen.add(identity);
    if (String(item?.userId || "") !== String(userId || "")) return sum;
    if (!["pending", "approved"].includes(String(item?.status || ""))) return sum;
    if (todayVN(Number(item?.createdAt || 0)) !== day) return sum;
    return sum + Math.max(0, Math.floor(Number(item?.amountVND || 0)));
  }, 0);
}

function normalizeAccountInfo(method, raw = {}) {
  const accountInfo = {
    account: String(raw.account || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 40),
    name: String(raw.name || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 60),
    bankName: String(raw.bankName || "").replace(/[\r\n\t]/g, " ").trim().slice(0, 60)
  };
  if (method !== "bank" && !accountInfo.bankName) accountInfo.bankName = method.toUpperCase();
  return accountInfo;
}

function makeOrderCode() {
  return makeId("BG").replace(/[^A-Za-z0-9]/g, "").slice(-12).toUpperCase();
}

function createWithdrawRequest({ db, user, amountVND, method = "bank", accountInfo = {}, source = "web", actionId = null }) {
  if (!db || !user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
  ensureWallet(user);
  const policy = getEconomyPolicy();
  const normalized = normalizeWithdrawAmount(amountVND, policy);

  if (!normalized.ok) {
    return { status: 400, body: { error: "INVALID_WITHDRAW_AMOUNT" } };
  }
  if (normalized.amountVND < policy.minWithdrawVND) {
    return {
      status: 400,
      body: {
        error: "MIN_WITHDRAW_LIMIT",
        min: policy.minWithdrawVND,
        normalizedAmount: normalized.amountVND,
        step: policy.withdrawStepVND
      }
    };
  }
  if (user.level < policy.minWithdrawLevel) {
    return { status: 403, body: { error: "LEVEL_TOO_LOW", needLevel: policy.minWithdrawLevel } };
  }
  if (getAccountAgeHours(user) < policy.minAccountAgeHours) {
    return { status: 403, body: { error: "ACCOUNT_AGE_TOO_NEW", needHours: policy.minAccountAgeHours } };
  }

  const usedToday = getWithdrawUsedToday(db, user.id);
  if (usedToday + normalized.amountVND > policy.maxWithdrawPerDayVND) {
    return {
      status: 429,
      body: {
        error: "DAILY_WITHDRAW_LIMIT",
        usedToday,
        remainingToday: Math.max(0, policy.maxWithdrawPerDayVND - usedToday),
        maxPerDay: policy.maxWithdrawPerDayVND
      }
    };
  }

  const normalizedMethod = String(method || "bank").trim().toLowerCase();
  if (!["bank", "momo", "zalopay"].includes(normalizedMethod)) {
    return { status: 400, body: { error: "INVALID_WITHDRAW_METHOD" } };
  }

  const normalizedAccount = normalizeAccountInfo(normalizedMethod, accountInfo);
  if (
    !normalizedAccount.account ||
    normalizedAccount.account.length < 4 ||
    !normalizedAccount.name ||
    (normalizedMethod === "bank" && !normalizedAccount.bankName)
  ) {
    return { status: 400, body: { error: "INVALID_ACCOUNT_RECEIVER_INFO" } };
  }

  const riskScore = calculateRisk(user);
  user.riskScore = riskScore;
  if (riskScore >= 61) {
    return { status: 403, body: { error: "SECURITY_SUSPICIOUS_BLOCK", riskScore } };
  }

  const amountRaw = normalized.amountVND;
  const fee = Math.max(
    policy.fees.minWithdrawFee,
    Math.floor(amountRaw * policy.fees.withdrawFeeRate)
  );
  const totalCost = amountRaw + fee;
  if (user.rewardVND < totalCost) {
    return { status: 400, body: { error: "NOT_ENOUGH_REWARD_VND", need: totalCost, balance: user.rewardVND } };
  }

  user.rewardVND -= totalCost;
  const now = Date.now();
  const withdraw = {
    id: makeId("wd"),
    orderCode: makeOrderCode(),
    userId: user.id,
    telegramId: String(user.telegramId || user.id),
    method: normalizedMethod,
    accountInfo: normalizedAccount,
    requestedAmountVND: normalized.requested,
    amountVND: amountRaw,
    roundedDown: normalized.rounded,
    fee,
    totalCost,
    riskScore,
    status: "pending",
    source: String(source || "web").slice(0, 32),
    createdAt: now,
    updatedAt: now
  };

  db.withdraws = Array.isArray(db.withdraws) ? db.withdraws : [];
  db.transactions = Array.isArray(db.transactions) ? db.transactions : [];
  db.withdraws.push(withdraw);
  db.transactions.push({
    id: makeId("tx"),
    ...(actionId ? { actionId } : {}),
    userId: user.id,
    type: source === "telegram_bot" ? "WITHDRAW_REQUEST_BOT" : "WITHDRAW_REQUEST",
    detail: {
      withdrawId: withdraw.id,
      orderCode: withdraw.orderCode,
      requestedAmountVND: normalized.requested,
      amountVND: amountRaw,
      fee,
      totalCost,
      usedTodayBefore: usedToday
    },
    createdAt: now
  });

  return {
    status: 200,
    body: {
      ok: true,
      withdraw,
      wallet: publicWallet(user),
      policy,
      usedToday: usedToday + amountRaw
    }
  };
}

function findWithdraw(db, idOrCode) {
  const target = String(idOrCode || "").trim().toUpperCase();
  if (!target) return null;
  const all = [
    ...(Array.isArray(db?.withdraws) ? db.withdraws : []),
    ...(Array.isArray(db?.withdrawArchive) ? db.withdrawArchive : [])
  ];
  return all.find(item =>
    String(item?.id || "").toUpperCase() === target ||
    String(item?.orderCode || "").toUpperCase() === target
  ) || null;
}

function approveWithdraw(db, idOrCode, actor = "admin", note = "") {
  const withdraw = findWithdraw(db, idOrCode);
  if (!withdraw) return { status: 404, body: { error: "WITHDRAW_NOT_FOUND" } };
  if (withdraw.status !== "pending") return { status: 409, body: { error: "WITHDRAW_NOT_PENDING", withdraw } };

  withdraw.status = "approved";
  withdraw.adminNote = String(note || "").slice(0, 500);
  withdraw.approvedBy = String(actor || "admin").slice(0, 100);
  withdraw.updatedAt = Date.now();
  db.transactions = Array.isArray(db.transactions) ? db.transactions : [];
  db.transactions.push({
    id: makeId("tx"),
    userId: withdraw.userId,
    type: "WITHDRAW_APPROVED",
    detail: { withdrawId: withdraw.id, orderCode: withdraw.orderCode, actor: withdraw.approvedBy },
    createdAt: Date.now()
  });
  return { status: 200, body: { ok: true, withdraw } };
}

function rejectWithdraw(db, idOrCode, actor = "admin", note = "") {
  const withdraw = findWithdraw(db, idOrCode);
  if (!withdraw) return { status: 404, body: { error: "WITHDRAW_NOT_FOUND" } };
  if (withdraw.status !== "pending") return { status: 409, body: { error: "WITHDRAW_NOT_PENDING", withdraw } };

  const user = db.users?.[withdraw.userId];
  if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
  ensureWallet(user);
  const refund = Math.max(0, Math.floor(Number(withdraw.totalCost || withdraw.amountVND || 0)));
  user.rewardVND = clampCurrency("rewardVND", user.rewardVND + refund);

  withdraw.status = "rejected";
  withdraw.refundVND = refund;
  withdraw.adminNote = String(note || "").slice(0, 500);
  withdraw.rejectedBy = String(actor || "admin").slice(0, 100);
  withdraw.updatedAt = Date.now();
  db.transactions = Array.isArray(db.transactions) ? db.transactions : [];
  db.transactions.push({
    id: makeId("tx"),
    userId: withdraw.userId,
    type: "WITHDRAW_REJECTED_REFUND",
    detail: { withdrawId: withdraw.id, orderCode: withdraw.orderCode, refund, actor: withdraw.rejectedBy },
    createdAt: Date.now()
  });
  return { status: 200, body: { ok: true, withdraw, refundVND: refund, wallet: publicWallet(user) } };
}

function publicWallet(user) {
  ensureWallet(user);
  return {
    earnedCoins: user.earnedCoins,
    paidGems: user.paidGems,
    rewardVND: user.rewardVND,
    adTickets: user.adTickets,
    level: user.level,
    exchangeToday: user.exchangeToday,
    riskScore: calculateRisk(user)
  };
}

module.exports = {
  todayVN,
  getAccountAgeHours,
  getEconomyPolicy,
  ensureWallet,
  normalizeWithdrawAmount,
  getWithdrawUsedToday,
  normalizeAccountInfo,
  createWithdrawRequest,
  findWithdraw,
  approveWithdraw,
  rejectWithdraw,
  publicWallet
};
