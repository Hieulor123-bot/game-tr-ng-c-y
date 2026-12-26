"use strict";

const { CROPS } = require("../config/crops");

const FRUIT_MARKET_IDS = Object.freeze([
  "carrot",
  "wheat",
  "cabbage",
  "corn",
  "tomato",
  "watermelon",
  "pineapple",
  "grape"
]);

const FRUIT_ENGLISH_NAMES = Object.freeze({
  carrot: "Carrot",
  wheat: "Wheat",
  cabbage: "Cabbage",
  corn: "Corn",
  tomato: "Tomato",
  watermelon: "Watermelon",
  pineapple: "Pineapple",
  grape: "Grape"
});

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function compactNumber(value) {
  return Math.max(0, Math.round(Number(value) || 0)).toLocaleString("vi-VN");
}

function durationLabel(milliseconds) {
  const totalSeconds = Math.max(1, Math.round(Number(milliseconds || 0) / 1000));
  if (totalSeconds < 60) return `${totalSeconds} giây`;
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} phút`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours} giờ ${minutes} phút` : `${hours} giờ`;
}

function seedCurrencyLabel(currency) {
  return currency === "paidGems" ? "Gem" : "Xu";
}

function fruitPriceText() {
  const cropsById = new Map(CROPS.map(crop => [crop.id, crop]));
  const lines = [
    "🍓 <b>BẢNG GIÁ CÂY TRỒNG</b>",
    "<i>Giá hạt giống · giá bán theo cân nặng</i>",
    ""
  ];

  for (const id of FRUIT_MARKET_IDS) {
    const crop = cropsById.get(id);
    if (!crop) continue;
    const shop = crop.shop || {};
    const seedPrice = compactNumber(shop.price);
    const seedQty = Math.max(1, Math.floor(Number(shop.qty || 1)));
    const seedUnit = seedCurrencyLabel(shop.currency);
    const sellPrice = compactNumber(crop.weight?.coinPerKg || crop.baseValue);
    const yieldMin = Math.max(1, Math.floor(Number(crop.yield?.min || 1)));
    const yieldMax = Math.max(yieldMin, Math.floor(Number(crop.yield?.max || yieldMin)));
    const yieldText = yieldMin === yieldMax ? `${yieldMin}` : `${yieldMin}-${yieldMax}`;
    const packText = seedQty > 1 ? ` / ${seedQty} hạt` : "";

    lines.push(
      `${crop.icon || "🌱"} <b>${escapeHtml(FRUIT_ENGLISH_NAMES[id] || crop.name)}</b> · <code>${escapeHtml(id)}</code>`,
      `Hạt: <b>${seedPrice} ${seedUnit}</b>${packText} · Bán: <b>${sellPrice} Xu/kg</b>`,
      `Lớn: ${durationLabel(crop.growMs)} · Thu: ${yieldText} quả`,
      ""
    );
  }

  lines.push(
    "📌 Tiền bán thực tế phụ thuộc cân nặng, số quả, mutation và hệ số lần thu hoạch.",
    "🔄 Giá trong bảng đọc trực tiếp từ cấu hình server hiện tại."
  );
  return lines.join("\n");
}

module.exports = {
  fruitPriceText,
  durationLabel,
  FRUIT_MARKET_IDS,
  FRUIT_ENGLISH_NAMES
};
