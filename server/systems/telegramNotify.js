"use strict";

const TelegramBot = require("node-telegram-bot-api");
const { withDBLock, readDB } = require("./db");
const { createDefaultUser } = require("./auth");
const { ensureUserState, findUser } = require("./user");
const { makeId } = require("./ids");
const {
  ensureWallet,
  getEconomyPolicy,
  normalizeWithdrawAmount,
  getWithdrawUsedToday,
  createWithdrawRequest,
  findWithdraw,
  approveWithdraw,
  rejectWithdraw,
  publicWallet
} = require("./walletSystem");
const {
  parseAdminIds,
  isAdminId,
  executeMutation,
  executeBankCredit,
  inspectUser,
  restockShop,
  rerollShop,
  adminHelp
} = require("./adminCommands");
const { fruitPriceText, durationLabel, FRUIT_MARKET_IDS } = require("./fruitPriceTable");

let bot = null;
let pollingToken = "";
let pollingRetryTimer = null;
let pollingStartInFlight = false;
let pollingRetryAttempt = 0;
let lastPollingLogAt = 0;
let sessionCleanupTimer = null;
const telegramRuntime = {
  enabled: false,
  state: "idle",
  polling: false,
  botId: "",
  botUsername: "",
  startedAt: 0,
  lastUpdateAt: 0,
  lastErrorAt: 0,
  lastError: ""
};
const withdrawSessions = new Map();
const SESSION_TTL_MS = 10 * 60 * 1000;
const MAX_WITHDRAW_SESSIONS = 5_000;
const POLLING_LOG_THROTTLE_MS = 60_000;


function sanitizeTelegramError(error) {
  const raw = String(error?.message || error || "UNKNOWN_TELEGRAM_ERROR");
  return raw
    .replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot<redacted>")
    .replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, "<redacted-token>")
    .slice(0, 300);
}

function retryAfterMs(error) {
  const seconds = Number(
    error?.response?.body?.parameters?.retry_after ??
    error?.response?.parameters?.retry_after ??
    error?.parameters?.retry_after
  );
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(15 * 60_000, seconds * 1000) : 0;
}

function logPollingProblem(label, message, level = "warn") {
  const now = Date.now();
  if (now - lastPollingLogAt < POLLING_LOG_THROTTLE_MS) return;
  lastPollingLogAt = now;
  const logger = console[level] || console.warn;
  logger(`${label}:`, message);
}

function getTelegramStatus() {
  return {
    enabled: telegramRuntime.enabled,
    state: telegramRuntime.state,
    polling: telegramRuntime.polling,
    botId: telegramRuntime.botId,
    botUsername: telegramRuntime.botUsername,
    startedAt: telegramRuntime.startedAt,
    lastUpdateAt: telegramRuntime.lastUpdateAt,
    lastErrorAt: telegramRuntime.lastErrorAt,
    lastError: telegramRuntime.lastError
  };
}

async function telegramApi(token, method, payload = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.ok) {
      const description = String(body?.description || `HTTP_${response.status}`);
      const error = new Error(`${method}: ${description}`);
      error.statusCode = response.status;
      error.telegramErrorCode = body?.error_code;
      throw error;
    }
    return body.result;
  } finally {
    clearTimeout(timeout);
  }
}

function clearPollingRetry() {
  if (!pollingRetryTimer) return;
  clearTimeout(pollingRetryTimer);
  pollingRetryTimer = null;
}

function schedulePollingRetry(delayMs = 0) {
  if (!bot || !pollingToken || pollingRetryTimer) return;
  pollingRetryAttempt += 1;
  const exponential = Math.min(5 * 60_000, 5_000 * (2 ** Math.min(6, pollingRetryAttempt - 1)));
  const waitMs = Math.max(delayMs, exponential) + Math.floor(Math.random() * 2_000);
  pollingRetryTimer = setTimeout(() => {
    pollingRetryTimer = null;
    startTelegramPolling().catch(error => {
      console.error("TELEGRAM_RESTART_FAILED:", sanitizeTelegramError(error));
    });
  }, waitMs);
  pollingRetryTimer.unref?.();
}

async function startTelegramPolling() {
  if (!bot || !pollingToken || pollingStartInFlight || bot.isPolling?.()) return;
  pollingStartInFlight = true;
  clearPollingRetry();
  telegramRuntime.state = "checking";
  telegramRuntime.polling = false;

  try {
    const me = await telegramApi(pollingToken, "getMe");
    telegramRuntime.botId = String(me?.id || "");
    telegramRuntime.botUsername = String(me?.username || "");

    await telegramApi(pollingToken, "deleteWebhook", { drop_pending_updates: false });

    // A zero-timeout probe catches the real 409 conflict before the library enters
    // its retry loop. It does not acknowledge or discard pending updates.
    await telegramApi(pollingToken, "getUpdates", {
      timeout: 0,
      limit: 1,
      allowed_updates: ["message", "callback_query", "pre_checkout_query"]
    });

    telegramRuntime.state = "starting";
    const pollingPromise = bot.startPolling({ restart: true });
    telegramRuntime.polling = true;
    telegramRuntime.state = "online";
    telegramRuntime.startedAt = Date.now();
    telegramRuntime.lastError = "";
    pollingRetryAttempt = 0;
    console.log(`TELEGRAM_POLLING_ONLINE: @${telegramRuntime.botUsername || "unknown"} id=${telegramRuntime.botId}`);

    Promise.resolve(pollingPromise).catch(error => {
      const message = sanitizeTelegramError(error);
      telegramRuntime.polling = false;
      telegramRuntime.state = "error";
      telegramRuntime.lastErrorAt = Date.now();
      telegramRuntime.lastError = message;
      logPollingProblem("TELEGRAM_POLLING_STOPPED", message, "error");
      schedulePollingRetry();
    });
  } catch (error) {
    const message = sanitizeTelegramError(error);
    telegramRuntime.polling = false;
    telegramRuntime.state = /409|Conflict/i.test(message) ? "conflict" : "error";
    telegramRuntime.lastErrorAt = Date.now();
    telegramRuntime.lastError = message;
    if (telegramRuntime.state === "conflict") {
      logPollingProblem("TELEGRAM_POLLING_CONFLICT", "token dang bi mot tien trinh polling khac su dung.", "error");
    } else {
      logPollingProblem("TELEGRAM_CONNECT_FAILED", message, "error");
    }
    schedulePollingRetry(telegramRuntime.state === "conflict" ? 30_000 : 15_000);
  } finally {
    pollingStartInFlight = false;
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function money(value) {
  return `${Math.max(0, Math.floor(Number(value || 0))).toLocaleString("vi-VN")}đ`;
}

function adminIds() {
  return parseAdminIds();
}

function isAdmin(id) {
  return isAdminId(id);
}

function gameUrl() {
  const value = String(process.env.PUBLIC_GAME_URL || "").trim().replace(/\/+$/, "");
  return /^https:\/\//i.test(value) ? value : "";
}

function adminUrl() {
  const explicit = String(process.env.ADMIN_PANEL_URL || "").trim().replace(/\/+$/, "");
  if (/^https:\/\//i.test(explicit)) return explicit;
  const base = gameUrl();
  return base ? `${base}/admin/` : "";
}

function getUserByTelegram(db, telegramId) {
  return findUser(db, String(telegramId || ""));
}

function getOrCreateTelegramUser(db, telegramId, username = "") {
  const id = String(telegramId || "").replace(/[^\d]/g, "");
  if (!id) return null;
  let user = getUserByTelegram(db, id);
  if (!user) {
    user = createDefaultUser({ id, telegramId: id, username });
    db.users[id] = user;
  }
  ensureUserState(user);
  user.telegramId = id;
  if (username) user.username = String(username).slice(0, 80);
  return user;
}

function activeSession(telegramId) {
  const key = String(telegramId);
  const session = withdrawSessions.get(key);
  if (!session) return null;
  if (Date.now() - Number(session.createdAt || 0) > SESSION_TTL_MS) {
    withdrawSessions.delete(key);
    return null;
  }
  return session;
}

function cleanupWithdrawSessions() {
  const now = Date.now();
  for (const [key, session] of withdrawSessions) {
    if (now - Number(session?.createdAt || 0) > SESSION_TTL_MS) withdrawSessions.delete(key);
  }
  if (withdrawSessions.size > MAX_WITHDRAW_SESSIONS) {
    [...withdrawSessions.entries()]
      .sort((a, b) => Number(a[1]?.createdAt || 0) - Number(b[1]?.createdAt || 0))
      .slice(0, withdrawSessions.size - MAX_WITHDRAW_SESSIONS)
      .forEach(([key]) => withdrawSessions.delete(key));
  }
}

function statusLabel(status) {
  const labels = { pending: "⏳ PENDING", approved: "✅ ĐÃ DUYỆT", rejected: "❌ TỪ CHỐI" };
  return labels[String(status)] || String(status || "UNKNOWN").toUpperCase();
}

function withdrawText(withdraw, title = "💸 LỆNH RÚT") {
  return [
    `<b>${escapeHtml(title)}</b>`,
    "",
    `🆔 Mã đơn: <code>${escapeHtml(withdraw.orderCode || withdraw.id)}</code>`,
    `👤 UID: <code>${escapeHtml(withdraw.userId)}</code>`,
    `💰 Nhận: <b>${money(withdraw.amountVND)}</b>`,
    `💳 Phí: <b>${money(withdraw.fee)}</b>`,
    `🏦 Kênh: <b>${escapeHtml(String(withdraw.method || "bank").toUpperCase())}</b>`,
    `🏷 Ngân hàng/Ví: <b>${escapeHtml(withdraw.accountInfo?.bankName || "")}</b>`,
    `🔢 Tài khoản: <code>${escapeHtml(withdraw.accountInfo?.account || "")}</code>`,
    `👤 Người nhận: <b>${escapeHtml(withdraw.accountInfo?.name || "")}</b>`,
    `📌 Trạng thái: <b>${escapeHtml(statusLabel(withdraw.status))}</b>`
  ].join("\n");
}

async function showFruitPrices(msg) {
  return safeSend(msg.chat.id, fruitPriceText(), { parse_mode: "HTML" });
}

async function safeSend(chatId, text, options = {}) {
  if (!bot || !chatId) return null;
  try {
    return await bot.sendMessage(chatId, text, options);
  } catch (err) {
    logPollingProblem("TELEGRAM_SEND_FAILED", sanitizeTelegramError(err));
    return null;
  }
}

async function notifyUserWithdrawStatus(withdraw) {
  const chatId = String(withdraw.telegramId || withdraw.userId || "");
  if (!/^\d+$/.test(chatId)) return;
  await safeSend(chatId, withdrawText(withdraw, withdraw.status === "approved" ? "✅ LỆNH RÚT ĐÃ DUYỆT" : "❌ LỆNH RÚT BỊ TỪ CHỐI"), {
    parse_mode: "HTML"
  });
}

async function sendWithdrawToAdmin(withdraw) {
  if (!bot || !withdraw) return false;
  const ids = adminIds();
  if (!ids.length) {
    console.warn("ADMIN_TG_ID(S) chưa đặt: không gửi được thông báo rút tiền.");
    return false;
  }

  for (const id of ids) {
    await safeSend(id, withdrawText(withdraw, "💸 LỆNH RÚT MỚI"), {
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[
          { text: "✅ Đã chuyển - Duyệt", callback_data: `wd_ok:${withdraw.id}` },
          { text: "❌ Từ chối + Hoàn", callback_data: `wd_no:${withdraw.id}` }
        ]]
      }
    });
  }
  return true;
}

function transactionDeltaVND(transaction) {
  const type = String(transaction?.type || "");
  const detail = transaction?.detail || {};
  if (type === "ADMIN_BANK_CREDIT") return Math.max(0, Number(detail.amount ?? (Number(detail.after) - Number(detail.before))));
  if (/^ADMIN_(ADD|TAKE|SET)_RESOURCE$/.test(type) && detail.itemId === "rewardVND") {
    return Number(detail.after || 0) - Number(detail.before || 0);
  }
  if (type === "EXCHANGE_EARNED_TO_REWARD") return Math.max(0, Number(detail.vndGain || 0));
  if (["WITHDRAW_REQUEST", "WITHDRAW_REQUEST_BOT"].includes(type)) return -Math.max(0, Number(detail.totalCost || detail.amountVND || 0));
  if (type === "WITHDRAW_REJECTED_REFUND") return Math.max(0, Number(detail.refund || 0));
  return 0;
}

function transactionLabel(transaction) {
  const type = String(transaction?.type || "");
  if (type === "ADMIN_BANK_CREDIT") return "Admin chuyển VNĐ";
  if (type === "ADMIN_ADD_RESOURCE") return "Admin cộng VNĐ";
  if (type === "ADMIN_TAKE_RESOURCE") return "Admin trừ VNĐ";
  if (type === "ADMIN_SET_RESOURCE") return "Admin đặt số dư";
  if (type === "EXCHANGE_EARNED_TO_REWARD") return "Đổi Xu sang VNĐ";
  if (["WITHDRAW_REQUEST", "WITHDRAW_REQUEST_BOT"].includes(type)) return "Tạo lệnh rút";
  if (type === "WITHDRAW_REJECTED_REFUND") return "Hoàn tiền lệnh rút";
  return type.replaceAll("_", " ").slice(0, 42);
}

function transactionTime(timestamp) {
  const date = new Date(Number(timestamp || 0));
  if (!Number.isFinite(date.getTime())) return "--:--";
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

function recentVndTransactions(db, userId, limit = 6) {
  return (Array.isArray(db?.transactions) ? db.transactions : [])
    .filter(item => String(item?.userId || "") === String(userId || ""))
    .map(item => ({ item, delta: transactionDeltaVND(item) }))
    .filter(entry => Number.isFinite(entry.delta) && entry.delta !== 0)
    .sort((a, b) => Number(b.item.createdAt || 0) - Number(a.item.createdAt || 0))
    .slice(0, Math.max(1, limit));
}

function balanceText({ user, wallet, policy, usedToday, transactions }) {
  const username = user.username ? `@${user.username}` : (user.firstName || "Chưa đặt username");
  const remainingToday = Math.max(0, policy.maxWithdrawPerDayVND - usedToday);
  const history = transactions.length
    ? transactions.map(({ item, delta }) => {
      const sign = delta > 0 ? "+" : "-";
      const icon = delta > 0 ? "🟢" : "🔴";
      return `${icon} <b>${sign}${money(Math.abs(delta))}</b> · ${escapeHtml(transactionLabel(item))}\n   <i>${escapeHtml(transactionTime(item.createdAt))}</i>`;
    })
    : ["Chưa có giao dịch VNĐ." ];

  return [
    "🌾 <b>BLOOM GARDEN - TÀI KHOẢN</b>",
    "━━━━━━━━━━━━━━━━━━━━━━",
    `👤 Người dùng: <b>${escapeHtml(username)}</b>`,
    `🆔 UID: <code>${escapeHtml(user.id)}</code>`,
    `⭐ Level: <b>${wallet.level}</b>`,
    "━━━━━━━━━━━━━━━━━━━━━━",
    `🍃 Xu game: <b>${wallet.earnedCoins.toLocaleString("vi-VN")}</b>`,
    `🇻🇳 VNĐ thưởng: <b>${money(wallet.rewardVND)}</b>`,
    `💎 Gem Stars: <b>${wallet.paidGems.toLocaleString("vi-VN")}</b>`,
    `🎬 Ad Ticket: <b>${wallet.adTickets.toLocaleString("vi-VN")}</b>`,
    "━━━━━━━━━━━━━━━━━━━━━━",
    `🏦 Min rút: <b>${money(policy.minWithdrawVND)}</b>`,
    `📆 Giới hạn ngày: <b>${money(policy.maxWithdrawPerDayVND)}</b>`,
    `🎯 Yêu cầu: <b>Lv.${Math.max(1, Number(policy.minWithdrawLevel || 1))}</b> · tài khoản <b>${Math.max(0, Number(policy.minAccountAgeHours || 0))} giờ</b>`,
    `📊 Đã rút hôm nay: <b>${money(usedToday)}</b> · Còn <b>${money(remainingToday)}</b>`,
    `🔢 Rút làm tròn xuống bội số <b>${money(policy.withdrawStepVND)}</b>`,
    `⏳ Xử lý: <b>${escapeHtml(policy.withdrawProcessingEta)}</b>`,
    "⚠️ Gem không rút được.",
    "━━━━━━━━━━━━━━━━━━━━━━",
    "📜 <b>GIAO DỊCH VNĐ GẦN ĐÂY</b>",
    ...history
  ].join("\n");
}

async function showStart(msg) {
  const url = gameUrl();
  const options = { parse_mode: "HTML" };
  const buttons = [];
  if (url) buttons.push([{ text: "🎮 MỞ BLOOM GARDEN", web_app: { url } }]);
  buttons.push([
    { text: "💰 XEM TÀI KHOẢN", callback_data: "wallet:show" },
    { text: "💸 RÚT VNĐ", callback_data: "withdraw:start" }
  ]);
  options.reply_markup = { inline_keyboard: buttons };
  return safeSend(msg.chat.id, [
    "🌾 <b>Bloom Garden</b>",
    "",
    "/play - Mở game",
    "/check_value - Xem tài khoản và giao dịch",
    "/fruit - Bảng giá cây trồng",
    "/withdraw - Bắt đầu rút VNĐ",
    "/orders - Lịch sử rút",
    "/id - Xem UID Telegram",
    "/cancel - Hủy nhập lệnh rút"
  ].join("\n"), options);
}

async function showBalance(msg) {
  const data = await withDBLock(async db => {
    const user = getOrCreateTelegramUser(db, msg.from.id, msg.from.username || msg.from.first_name || "");
    const wallet = publicWallet(user);
    const policy = getEconomyPolicy();
    return {
      user,
      wallet,
      policy,
      usedToday: getWithdrawUsedToday(db, user.id),
      transactions: recentVndTransactions(db, user.id, 6)
    };
  });
  return safeSend(msg.chat.id, balanceText(data), {
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [[
        { text: "💸 RÚT VNĐ", callback_data: "withdraw:start" },
        { text: "🔄 LÀM MỚI", callback_data: "wallet:show" }
      ]]
    }
  });
}

async function promptWithdrawAmount(msg) {
  const telegramId = String(msg.from.id);
  const data = await withDBLock(async db => {
    const user = getOrCreateTelegramUser(db, telegramId, msg.from.username || msg.from.first_name || "");
    const policy = getEconomyPolicy();
    return {
      user,
      policy,
      usedToday: getWithdrawUsedToday(db, user.id)
    };
  });
  const remaining = Math.max(0, data.policy.maxWithdrawPerDayVND - data.usedToday);
  withdrawSessions.set(telegramId, {
    step: "amount",
    createdAt: Date.now(),
    accountInfo: {}
  });
  return safeSend(msg.chat.id, [
    "💸 <b>NHẬP SỐ TIỀN CẦN RÚT</b>",
    "",
    `Số dư: <b>${money(data.user.rewardVND)}</b>`,
    `Min: <b>${money(data.policy.minWithdrawVND)}</b>`,
    `Còn hạn mức hôm nay: <b>${money(remaining)}</b>`,
    `Bot tự làm tròn xuống bội số <b>${money(data.policy.withdrawStepVND)}</b>.`,
    "",
    "Ví dụ: <code>79995</code> sẽ thành <b>75.000đ</b>.",
    "Gửi <code>/cancel</code> để hủy."
  ].join("\n"), { parse_mode: "HTML" });
}

function withdrawErrorText(body, policy) {
  const error = String(body?.error || "UNKNOWN");
  if (error === "DAILY_WITHDRAW_LIMIT") {
    return `❌ Vượt giới hạn ngày. Bạn còn rút được <b>${money(body.remainingToday)}</b>.`;
  }
  if (error === "MIN_WITHDRAW_LIMIT") {
    return `❌ Sau khi làm tròn, số tiền phải từ <b>${money(policy.minWithdrawVND)}</b>.`;
  }
  if (error === "LEVEL_TOO_LOW") return `❌ Cần đạt <b>Lv.${body.needLevel || policy.minWithdrawLevel}</b> mới được rút.`;
  if (error === "ACCOUNT_AGE_TOO_NEW") return `❌ Tài khoản chưa đủ thời gian hoạt động để rút.`;
  if (error === "NOT_ENOUGH_REWARD_VND") return `❌ Không đủ số dư. Cần cả phí: <b>${money(body.need)}</b>; đang có <b>${money(body.balance)}</b>.`;
  return `❌ Không tạo được lệnh: <code>${escapeHtml(error)}</code>`;
}

async function beginWithdraw(msg, amountRaw) {
  const telegramId = String(msg.from.id);
  const policy = getEconomyPolicy();
  const normalized = normalizeWithdrawAmount(Number(String(amountRaw || "").replace(/[^\d]/g, "")), policy);
  if (!normalized.ok || normalized.amountVND < policy.minWithdrawVND) {
    return safeSend(msg.chat.id, `❌ Số tiền không hợp lệ. Min rút: <b>${money(policy.minWithdrawVND)}</b>; bội số ${money(policy.withdrawStepVND)}.`, { parse_mode: "HTML" });
  }

  const preview = await withDBLock(async db => {
    const user = getOrCreateTelegramUser(db, telegramId, msg.from.username || msg.from.first_name || "");
    ensureWallet(user);
    const usedToday = getWithdrawUsedToday(db, user.id);
    const fee = Math.max(policy.fees.minWithdrawFee, Math.floor(normalized.amountVND * policy.fees.withdrawFeeRate));
    return { user, fee, total: normalized.amountVND + fee, usedToday };
  });

  if (preview.user.level < policy.minWithdrawLevel) {
    return safeSend(msg.chat.id, `❌ Cần đạt <b>Lv.${policy.minWithdrawLevel}</b> mới được rút.`, { parse_mode: "HTML" });
  }
  if (preview.usedToday + normalized.amountVND > policy.maxWithdrawPerDayVND) {
    return safeSend(msg.chat.id, `❌ Vượt giới hạn ngày. Còn rút được <b>${money(Math.max(0, policy.maxWithdrawPerDayVND - preview.usedToday))}</b>.`, { parse_mode: "HTML" });
  }
  if (preview.user.rewardVND < preview.total) {
    return safeSend(msg.chat.id, `❌ Không đủ số dư. Cần cả phí: <b>${money(preview.total)}</b>; đang có <b>${money(preview.user.rewardVND)}</b>.`, { parse_mode: "HTML" });
  }

  withdrawSessions.set(telegramId, {
    step: "method",
    amountVND: normalized.amountVND,
    requestedAmountVND: normalized.requested,
    createdAt: Date.now(),
    accountInfo: {}
  });
  const lines = [
    "🏦 <b>TẠO LỆNH RÚT</b>",
    `Số tiền nhập: <b>${money(normalized.requested)}</b>`,
    `Số tiền nhận: <b>${money(normalized.amountVND)}</b>`,
    `Phí dự kiến: <b>${money(preview.fee)}</b>`
  ];
  if (normalized.rounded) lines.push(`ℹ️ Đã làm tròn xuống theo bội số ${money(policy.withdrawStepVND)}.`);
  lines.push("", "Chọn phương thức:");
  return safeSend(msg.chat.id, lines.join("\n"), {
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[
      { text: "🏦 Ngân hàng", callback_data: "wd_method:bank" },
      { text: "MoMo", callback_data: "wd_method:momo" },
      { text: "ZaloPay", callback_data: "wd_method:zalopay" }
    ]] }
  });
}

async function finishWithdraw(msg, session) {
  const telegramId = String(msg.from.id);
  const result = await withDBLock(async db => {
    const user = getOrCreateTelegramUser(db, telegramId, msg.from.username || msg.from.first_name || "");
    return createWithdrawRequest({
      db,
      user,
      amountVND: session.amountVND,
      method: session.method,
      accountInfo: session.accountInfo,
      source: "telegram_bot",
      actionId: makeId("botact")
    });
  });

  if (result.status !== 200) {
    withdrawSessions.delete(telegramId);
    return safeSend(msg.chat.id, withdrawErrorText(result.body, getEconomyPolicy()), { parse_mode: "HTML" });
  }

  withdrawSessions.delete(telegramId);
  await safeSend(msg.chat.id, withdrawText(result.body.withdraw, "✅ ĐÃ TẠO LỆNH RÚT"), { parse_mode: "HTML" });
  await sendWithdrawToAdmin(result.body.withdraw);
  return result.body.withdraw;
}

async function handleSessionMessage(msg) {
  if (!msg.text || msg.text.startsWith("/")) return;
  const telegramId = String(msg.from.id);
  const session = activeSession(telegramId);
  if (!session) return;
  const input = String(msg.text).replace(/[\r\n\t]/g, " ").trim();

  if (session.step === "amount") {
    return beginWithdraw(msg, input);
  }
  if (session.step === "bankName") {
    if (input.length < 2) return safeSend(msg.chat.id, "❌ Tên ngân hàng quá ngắn. Nhập lại:");
    session.accountInfo.bankName = input.slice(0, 60);
    session.step = "account";
    return safeSend(msg.chat.id, "🔢 Nhập số tài khoản/số điện thoại nhận tiền:");
  }
  if (session.step === "account") {
    const account = input.replace(/\s+/g, "");
    if (account.length < 4 || account.length > 40) return safeSend(msg.chat.id, "❌ Tài khoản không hợp lệ. Nhập lại:");
    session.accountInfo.account = account;
    session.step = "name";
    return safeSend(msg.chat.id, "👤 Nhập đúng họ tên người nhận:");
  }
  if (session.step === "name") {
    if (input.length < 2) return safeSend(msg.chat.id, "❌ Tên người nhận không hợp lệ. Nhập lại:");
    session.accountInfo.name = input.slice(0, 60);
    return finishWithdraw(msg, session);
  }
}

async function showOrders(msg) {
  const telegramId = String(msg.from.id);
  const db = readDB();
  const user = getUserByTelegram(db, telegramId);
  if (!user) return safeSend(msg.chat.id, "Bạn chưa có tài khoản Bloom Garden.");
  const all = [
    ...(Array.isArray(db.withdraws) ? db.withdraws : []),
    ...(Array.isArray(db.withdrawArchive) ? db.withdrawArchive : [])
  ]
    .filter(item => item.userId === user.id)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 10);
  if (!all.length) return safeSend(msg.chat.id, "Bạn chưa có lệnh rút nào.");
  return safeSend(msg.chat.id, all.map(item =>
    `${statusLabel(item.status)} · <code>${escapeHtml(item.orderCode || item.id)}</code> · <b>${money(item.amountVND)}</b>`
  ).join("\n"), { parse_mode: "HTML" });
}

async function showOrder(msg, code) {
  const db = readDB();
  const withdraw = findWithdraw(db, code);
  if (!withdraw) return safeSend(msg.chat.id, "❌ Không tìm thấy mã đơn.");
  if (!isAdmin(msg.from.id) && String(withdraw.telegramId || withdraw.userId) !== String(msg.from.id)) {
    return safeSend(msg.chat.id, "❌ Bạn không có quyền xem đơn này.");
  }
  return safeSend(msg.chat.id, withdrawText(withdraw), { parse_mode: "HTML" });
}

async function adminPending(msg) {
  if (!isAdmin(msg.from.id)) return safeSend(msg.chat.id, "❌ Không có quyền.");
  const list = (readDB().withdraws || [])
    .filter(item => item.status === "pending")
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 20);
  if (!list.length) return safeSend(msg.chat.id, "Không có lệnh rút pending.");
  return safeSend(msg.chat.id, list.map(item =>
    `⏳ <code>${escapeHtml(item.orderCode || item.id)}</code> · UID <code>${escapeHtml(item.userId)}</code> · <b>${money(item.amountVND)}</b>`
  ).join("\n"), { parse_mode: "HTML" });
}

async function handleWithdrawDecision(query, approve) {
  if (!isAdmin(query.from.id)) {
    return bot.answerCallbackQuery(query.id, { text: "Không có quyền.", show_alert: true });
  }
  const id = String(query.data || "").split(":").slice(1).join(":");
  const result = await withDBLock(async db =>
    approve
      ? approveWithdraw(db, id, `telegram:${query.from.id}`)
      : rejectWithdraw(db, id, `telegram:${query.from.id}`)
  );

  if (result.status !== 200) {
    return bot.answerCallbackQuery(query.id, { text: result.body?.error || "Không xử lý được.", show_alert: true });
  }

  await bot.answerCallbackQuery(query.id, { text: approve ? "Đã duyệt." : "Đã từ chối và hoàn tiền." });
  if (query.message) {
    await bot.editMessageText(withdrawText(result.body.withdraw, approve ? "✅ LỆNH RÚT ĐÃ DUYỆT" : "❌ LỆNH RÚT ĐÃ TỪ CHỐI"), {
      chat_id: query.message.chat.id,
      message_id: query.message.message_id,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [] }
    }).catch(err => console.error("TELEGRAM_EDIT_WITHDRAW_FAILED:", err.message));
  }
  await notifyUserWithdrawStatus(result.body.withdraw);
}

async function runAdminCommand(msg, executor) {
  if (!isAdmin(msg.from?.id)) return safeSend(msg.chat.id, "❌ Không có quyền.");
  try {
    const result = await executor({
      text: msg.text,
      senderId: msg.from.id,
      senderUsername: msg.from.username || msg.from.first_name || ""
    });
    return safeSend(msg.chat.id, result?.text || "Không có kết quả.", { parse_mode: "HTML" });
  } catch (error) {
    console.error("ADMIN_COMMAND_FAILED:", String(msg.text || "").slice(0, 120), error);
    return safeSend(msg.chat.id, "❌ Lệnh admin lỗi. Kiểm tra console server.");
  }
}

function registerCommands() {
  bot.on("message", msg => {
    telegramRuntime.lastUpdateAt = Date.now();
    const command = String(msg.text || "").match(/^\/[^\s@]+/)?.[0] || "";
    if (command && process.env.TELEGRAM_DEBUG === "true") {
      console.log(`TELEGRAM_COMMAND_RECEIVED: ${command.slice(0, 40)}`);
    }
  });
  bot.onText(/^\/ping(?:@\w+)?$/i, msg => safeSend(msg.chat.id, "🏓 PONG · Telegram polling đang hoạt động."));
  bot.onText(/^\/start(?:@\w+)?(?:\s+.*)?$/i, msg => showStart(msg));
  bot.onText(/^\/play(?:@\w+)?$/i, msg => showStart(msg));
  bot.onText(/^\/id(?:@\w+)?$/i, msg => safeSend(msg.chat.id, `UID Telegram: <code>${msg.from.id}</code>`, { parse_mode: "HTML" }));
  bot.onText(/^\/(?:check_value|value)(?:@\w+)?$/i, msg => showBalance(msg));
  bot.onText(/^\/(?:fruit|fruits|price|prices)(?:@\w+)?$/i, msg => showFruitPrices(msg));
  bot.onText(/^\/withdraw(?:@\w+)?$/i, msg => promptWithdrawAmount(msg));
  bot.onText(/^\/withdraw(?:@\w+)?\s+([\d.,_\s]+)$/i, (msg, match) => beginWithdraw(msg, match?.[1]));
  bot.onText(/^\/orders(?:@\w+)?$/i, msg => showOrders(msg));
  bot.onText(/^\/(?:order|check_order)(?:@\w+)?\s+([A-Za-z0-9_:-]+)$/i, (msg, match) => showOrder(msg, match?.[1]));
  bot.onText(/^\/cancel(?:@\w+)?$/i, msg => {
    withdrawSessions.delete(String(msg.from.id));
    return safeSend(msg.chat.id, "Đã hủy thao tác đang nhập.");
  });
  bot.onText(/^\/help(?:@\w+)?$/i, msg => showStart(msg));

  bot.onText(/^\/pending(?:@\w+)?$/i, msg => adminPending(msg));
  bot.onText(/^\/(?:check_uid|inventory)(?:@\w+)?(?:\s+\S+)?$/i, msg => runAdminCommand(msg, inspectUser));
  bot.onText(/^\/(?:add|take|delete|set)(?:@\w+)?(?:\s+.+)?$/i, msg => runAdminCommand(msg, executeMutation));
  bot.onText(/^\/(?:bank|bank_add)(?:@\w+)?(?:\s+.+)?$/i, msg => runAdminCommand(msg, executeBankCredit));
  bot.onText(/^\/(?:restock|resock)(?:@\w+)?(?:\s+.+)?$/i, msg => runAdminCommand(msg, restockShop));
  bot.onText(/^\/(?:reroll_shop|rerollshop)(?:@\w+)?$/i, msg => runAdminCommand(msg, rerollShop));
  bot.onText(/^\/(?:help_admin|admin)(?:@\w+)?$/i, msg => {
    if (!isAdmin(msg.from.id)) return safeSend(msg.chat.id, "❌ Không có quyền.");
    const url = adminUrl();
    const options = { parse_mode: "HTML" };
    if (url) options.reply_markup = { inline_keyboard: [[{ text: "🛠 MỞ ADMIN PANEL", url }]] };
    return safeSend(msg.chat.id, adminHelp(), options);
  });

  bot.on("message", msg => handleSessionMessage(msg).catch(err => console.error("WITHDRAW_SESSION_ERROR:", err)));
  bot.on("callback_query", async query => {
    const data = String(query.data || "");
    if (data === "wallet:show") {
      await bot.answerCallbackQuery(query.id, { text: "Đang tải tài khoản..." });
      return showBalance({ chat: { id: query.message.chat.id }, from: query.from });
    }
    if (data === "withdraw:start") {
      await bot.answerCallbackQuery(query.id, { text: "Nhập số tiền cần rút." });
      return promptWithdrawAmount({ chat: { id: query.message.chat.id }, from: query.from });
    }
    if (data.startsWith("wd_ok:")) return handleWithdrawDecision(query, true);
    if (data.startsWith("wd_no:")) return handleWithdrawDecision(query, false);
    if (data.startsWith("wd_method:")) {
      const session = activeSession(query.from.id);
      if (!session) return bot.answerCallbackQuery(query.id, { text: "Phiên đã hết hạn. Gõ lại /withdraw.", show_alert: true });
      const method = data.split(":")[1];
      if (!["bank", "momo", "zalopay"].includes(method)) return bot.answerCallbackQuery(query.id, { text: "Phương thức không hợp lệ." });
      session.method = method;
      session.step = method === "bank" ? "bankName" : "account";
      session.accountInfo.bankName = method === "bank" ? "" : method.toUpperCase();
      await bot.answerCallbackQuery(query.id, { text: "Đã chọn." });
      return safeSend(query.message.chat.id, method === "bank" ? "🏷 Nhập tên ngân hàng:" : "📱 Nhập số điện thoại tài khoản nhận tiền:");
    }
  });
}

function initTelegramNotify() {
  if (bot) return bot;
  const token = String(process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || process.env.TG_BOT_TOKEN || "").trim();
  telegramRuntime.enabled = process.env.DISABLE_TELEGRAM_BOT !== "true";
  if (!token || token.includes("put_")) {
    telegramRuntime.state = "disabled";
    telegramRuntime.lastError = "BOT_TOKEN_MISSING";
    console.log("Telegram bot disabled: BOT_TOKEN chưa cấu hình.");
    return null;
  }

  pollingToken = token;
  bot = new TelegramBot(token, { polling: false });
  bot.on("polling_error", err => {
    const message = sanitizeTelegramError(err);
    telegramRuntime.polling = Boolean(bot?.isPolling?.());
    telegramRuntime.state = /409|Conflict/i.test(message) ? "conflict" : "error";
    telegramRuntime.lastErrorAt = Date.now();
    telegramRuntime.lastError = message;
    const shouldRestart = telegramRuntime.state === "conflict" || /429|Too Many Requests/i.test(message);
    if (telegramRuntime.state === "conflict") {
      logPollingProblem("TELEGRAM_POLLING_CONFLICT", "token dang bi mot tien trinh polling khac su dung.", "error");
    } else {
      const transient = /EAI_AGAIN|ECONNRESET|ETIMEDOUT|ECONNABORTED/i.test(message);
      logPollingProblem("TELEGRAM_POLLING_RETRY", message, transient ? "warn" : "error");
    }
    if (shouldRestart) {
      Promise.resolve(bot.stopPolling?.({ cancel: true }))
        .catch(() => {})
        .finally(() => schedulePollingRetry(retryAfterMs(err)));
    }
  });
  bot.on("webhook_error", err => {
    const message = sanitizeTelegramError(err);
    telegramRuntime.lastErrorAt = Date.now();
    telegramRuntime.lastError = message;
    console.error("TELEGRAM_WEBHOOK_ERROR:", message);
  });

  registerCommands();
  cleanupWithdrawSessions();
  if (!sessionCleanupTimer) {
    sessionCleanupTimer = setInterval(cleanupWithdrawSessions, 60_000);
    sessionCleanupTimer.unref?.();
  }
  bot.setMyCommands([
    { command: "play", description: "Mở Bloom Garden" },
    { command: "check_value", description: "Tài khoản và giao dịch" },
    { command: "fruit", description: "Bảng giá cây trồng" },
    { command: "withdraw", description: "Rút VNĐ thưởng" },
    { command: "orders", description: "Lịch sử rút" },
    { command: "id", description: "Xem UID Telegram" },
    { command: "ping", description: "Kiểm tra bot đang hoạt động" },
    { command: "cancel", description: "Hủy thao tác" }
  ]).catch(err => console.warn("SET_BOT_COMMANDS_FAILED:", sanitizeTelegramError(err)));

  startTelegramPolling().catch(error => {
    console.error("TELEGRAM_BOOTSTRAP_FAILED:", sanitizeTelegramError(error));
  });
  console.log("Telegram Bloom Garden Bot initializing (wallet/admin v5).");
  return bot;
}

async function stopTelegramNotify() {
  clearPollingRetry();
  if (sessionCleanupTimer) {
    clearInterval(sessionCleanupTimer);
    sessionCleanupTimer = null;
  }
  withdrawSessions.clear();
  const current = bot;
  bot = null;
  pollingToken = "";
  pollingStartInFlight = false;
  pollingRetryAttempt = 0;
  telegramRuntime.polling = false;
  telegramRuntime.state = "stopped";
  if (current?.isPolling?.()) await current.stopPolling({ cancel: true }).catch(() => {});
}

module.exports = {
  initTelegramNotify,
  stopTelegramNotify,
  sendWithdrawToAdmin,
  getTelegramStatus,
  _test: {
    getOrCreateTelegramUser,
    withdrawText,
    isAdmin,
    adminIds,
    telegramApi,
    fruitPriceText,
    durationLabel,
    FRUIT_MARKET_IDS,
    transactionDeltaVND,
    transactionLabel,
    recentVndTransactions,
    balanceText
  }
};
