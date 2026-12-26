"use strict";
const exchange = require("../config/exchange");

let cachedRate = {
  realRate: 26000,
  rateUsed: 26000,
  vndPer001U: 260,
  updatedAt: Date.now(),
  source: "fallback"
};

async function updateRate() {
  const apiKey = String(process.env.EXCHANGE_API_KEY || "");
  if (!apiKey || apiKey.includes("put_")) return cachedRate;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const url = `https://api.freecurrencyapi.com/v1/latest?apikey=${encodeURIComponent(apiKey)}&currencies=VND`;
    const response = await fetch(url, { signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    const realRate = Number(data?.data?.VND);
    if (!response.ok || !Number.isFinite(realRate) || realRate < 10_000 || realRate > 100_000) {
      console.warn("RATE_API_INVALID_RESPONSE:", response.status);
      return cachedRate;
    }

    const rateUsed = exchange.getGameRate(realRate);
    cachedRate = {
      realRate,
      rateUsed,
      vndPer001U: Math.floor(rateUsed / 100),
      updatedAt: Date.now(),
      source: "freecurrencyapi"
    };
    console.log("Rate updated:", cachedRate);
    return cachedRate;
  } catch (err) {
    console.warn("RATE_UPDATE_FAILED:", err.name === "AbortError" ? "timeout" : err.message);
    return cachedRate;
  } finally {
    clearTimeout(timer);
  }
}

function getRate() {
  return { ...cachedRate };
}

module.exports = { updateRate, getRate };
