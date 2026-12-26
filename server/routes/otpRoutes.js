"use strict";
const express = require("express");
const https = require("https");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const router = express.Router();

const { withDBRead, withDBLock } = require("../systems/db");
const { createDefaultUser, createToken, jwtSecret } = require("../systems/auth");
const { ensureUserState, findUser } = require("../systems/user");
const { buildOtpTelegramMessage } = require("../systems/otpMessage");

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

const otpRequestQueues = new Map();

async function withOtpRequestLock(telegramId, callback) {
  const key = String(telegramId);
  const previous = otpRequestQueues.get(key) || Promise.resolve();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const tail = previous.catch(() => {}).then(() => gate);
  otpRequestQueues.set(key, tail);

  await previous.catch(() => {});
  try {
    return await callback();
  } finally {
    release();
    if (otpRequestQueues.get(key) === tail) otpRequestQueues.delete(key);
  }
}

const otpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "OTP_RATE_LIMIT", message: "Thao tác quá nhanh. Thử lại sau." }
});
router.use(otpLimiter);

function cleanTelegramId(value) {
  return String(value || "").replace(/[^\d]/g, "").slice(0, 24);
}

function generateCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashCode(telegramId, code) {
  return crypto.createHmac("sha256", jwtSecret()).update(`${telegramId}:${code}`).digest("hex");
}

function equalHex(a, b) {
  try {
    const aa = Buffer.from(String(a), "hex");
    const bb = Buffer.from(String(b), "hex");
    return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
  } catch {
    return false;
  }
}

function botToken() {
  return process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || process.env.TG_BOT_TOKEN || "";
}

function sendTelegramMessage(chatId, text, options = {}) {
  return new Promise((resolve, reject) => {
    const token = botToken();
    if (!token || token.includes("put_")) return reject(new Error("BOT_TOKEN_MISSING"));

    const params = { chat_id: String(chatId), text: String(text), parse_mode: "HTML" };
    if (options.reply_markup) params.reply_markup = JSON.stringify(options.reply_markup);
    const body = new URLSearchParams(params).toString();
    const request = https.request({
      hostname: "api.telegram.org",
      port: 443,
      method: "POST",
      path: `/bot${token}/sendMessage`,
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "content-length": Buffer.byteLength(body)
      },
      timeout: 10_000
    }, response => {
      let data = "";
      response.on("data", chunk => { data += chunk; });
      response.on("end", () => {
        try {
          const json = JSON.parse(data || "{}");
          if (!json.ok) return reject(new Error(json.description || "TELEGRAM_SEND_FAILED"));
          return resolve(json);
        } catch (err) {
          return reject(err);
        }
      });
    });
    request.on("error", reject);
    request.on("timeout", () => request.destroy(new Error("TELEGRAM_TIMEOUT")));
    request.write(body);
    request.end();
  });
}

router.post("/request", async (req, res) => {
  const telegramId = cleanTelegramId(req.body.telegramId || req.body.uid || req.query.telegramId);
  if (telegramId.length < 5) {
    return res.status(400).json({ ok: false, error: "INVALID_TELEGRAM_ID", message: "UID Telegram không hợp lệ." });
  }

  // Serialize requests per Telegram account. The second OTP is not generated or
  // sent until the first request has completed, preventing out-of-order codes.
  return withOtpRequestLock(telegramId, async () => {
    const code = generateCode();
    const requestId = crypto.randomBytes(16).toString("hex");
    await withDBLock(async db => {
      db.loginOtps[telegramId] = {
        requestId,
        codeHash: hashCode(telegramId, code),
        expiresAt: Date.now() + OTP_TTL_MS,
        attempts: 0,
        createdAt: Date.now(),
        requestIp: String(req.ip || "")
      };
      return { status: 200 };
    });

    try {
      const otpMessage = buildOtpTelegramMessage(code);
      await sendTelegramMessage(telegramId, otpMessage.text, otpMessage.options);
    } catch (err) {
      await withDBLock(async db => {
        if (db.loginOtps?.[telegramId]?.requestId === requestId) delete db.loginOtps[telegramId];
        return { status: 200 };
      });
      const message = String(err.message || err);
      const userError = /chat not found|blocked|deactivated|TELEGRAM_SEND_FAILED|BOT_TOKEN_MISSING/i.test(message);
      return res.status(userError ? 400 : 500).json({
        ok: false,
        error: userError ? "TELEGRAM_SEND_FAILED" : "OTP_REQUEST_FAILED",
        message: userError
          ? "Bot không gửi được mã. Hãy bấm /start trong bot trước rồi thử lại."
          : "Lỗi gửi mã xác thực."
      });
    }

    const current = await withDBRead(db => db.loginOtps?.[telegramId]?.requestId === requestId);
    if (!current) {
      return res.status(409).json({
        ok: false,
        error: "OTP_SUPERSEDED",
        message: "Đã có mã mới hơn. Hãy dùng tin nhắn OTP mới nhất."
      });
    }

    const body = { ok: true, expiresInSec: 300, message: "Đã gửi mã xác thực về bot Telegram." };
    if (process.env.DEV_AUTH === "true" && process.env.DEV_OTP_RETURN_CODE === "true") body.devCode = code;
    return res.json(body);
  });
});

router.post("/verify", async (req, res) => {
  const telegramId = cleanTelegramId(req.body.telegramId || req.body.uid || req.query.telegramId);
  const code = String(req.body.code || req.query.code || "").replace(/[^\d]/g, "");
  if (telegramId.length < 5) {
    return res.status(400).json({ ok: false, error: "INVALID_TELEGRAM_ID", message: "UID Telegram không hợp lệ." });
  }
  if (code.length !== 6) {
    return res.status(400).json({ ok: false, error: "INVALID_CODE", message: "Mã xác thực phải có 6 số." });
  }

  const result = await withDBLock(async db => {
    const otp = db.loginOtps[telegramId];
    if (!otp) return { ok: false, error: "OTP_NOT_FOUND", message: "Chưa có mã hoặc mã đã hết hạn." };
    if (Date.now() > Number(otp.expiresAt || 0)) {
      delete db.loginOtps[telegramId];
      return { ok: false, error: "OTP_EXPIRED", message: "Mã đã hết hạn. Hãy gửi lại mã mới." };
    }

    otp.attempts = Number(otp.attempts || 0) + 1;
    if (otp.attempts > MAX_ATTEMPTS) {
      delete db.loginOtps[telegramId];
      return { ok: false, error: "OTP_TOO_MANY_ATTEMPTS", message: "Nhập sai quá nhiều lần. Hãy gửi lại mã mới." };
    }

    if (!equalHex(otp.codeHash, hashCode(telegramId, code))) {
      return { ok: false, error: "OTP_WRONG", message: "Mã xác thực không đúng." };
    }

    let user = findUser(db, telegramId);
    if (!user) {
      user = createDefaultUser({ id: telegramId, telegramId, username: "" });
      db.users[telegramId] = user;
    }
    ensureUserState(user);
    user.telegramId = telegramId;
    user.linkedTelegramId = telegramId;
    user.loginVerifiedAt = Date.now();
    delete db.loginOtps[telegramId];

    return {
      ok: true,
      userId: user.id,
      telegramId,
      token: createToken(user),
      user,
      message: "Xác thực thành công."
    };
  });

  return res.status(result.ok ? 200 : 400).json(result);
});

module.exports = router;
