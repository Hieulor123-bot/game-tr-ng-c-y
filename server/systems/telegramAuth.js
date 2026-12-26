"use strict";
const crypto = require("crypto");

function safeHexEqual(a, b) {
  try {
    const aa = Buffer.from(String(a || ""), "hex");
    const bb = Buffer.from(String(b || ""), "hex");
    return aa.length > 0 && aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
  } catch {
    return false;
  }
}

function verifyTelegramInitData(initData, botToken) {
  if (typeof initData !== "string" || !initData || !botToken) return null;
  if (Buffer.byteLength(initData, "utf8") > 16_384) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!/^[a-f0-9]{64}$/i.test(String(hash || ""))) return null;
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  if (!safeHexEqual(calculatedHash, hash)) return null;

  const authDate = Number(params.get("auth_date"));
  const nowSeconds = Math.floor(Date.now() / 1000);
  const maxAge = Math.max(60, Number(process.env.TELEGRAM_INITDATA_MAX_AGE_SEC || 3600));
  if (!Number.isSafeInteger(authDate) || authDate <= 0) return null;
  if (authDate > nowSeconds + 60 || nowSeconds - authDate > maxAge) return null;

  const userRaw = params.get("user");
  if (!userRaw || Buffer.byteLength(userRaw, "utf8") > 8192) return null;
  try {
    const user = JSON.parse(userRaw);
    if (!user || !/^\d+$/.test(String(user.id || ""))) return null;
    return user;
  } catch {
    return null;
  }
}

module.exports = { verifyTelegramInitData };
