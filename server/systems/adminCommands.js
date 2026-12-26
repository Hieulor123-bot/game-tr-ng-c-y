"use strict";

const { withDBLock, readDB } = require("./db");
const { createDefaultUser } = require("./auth");
const { CURRENCY_LIMITS, ensureUserState, findUser, safeNumber } = require("./user");
const { makeId } = require("./ids");
const { CROPS, getCrop } = require("../config/crops");
const { ensureShopRotation } = require("./shopRotation");

const MAX_BY_FIELD = Object.freeze({
  earnedCoins: CURRENCY_LIMITS.earnedCoins,
  paidGems: CURRENCY_LIMITS.paidGems,
  rewardVND: CURRENCY_LIMITS.rewardVND,
  energy: 1_000_000,
  adTickets: 1_000_000,
  level: 100
});

const RESOURCE_ALIASES = new Map([
  ["xu", "earnedCoins"],
  ["coin", "earnedCoins"],
  ["coins", "earnedCoins"],
  ["money", "earnedCoins"],
  ["tien", "earnedCoins"],
  ["tele", "earnedCoins"],
  ["gem", "paidGems"],
  ["gems", "paidGems"],
  ["kimcuong", "paidGems"],
  ["vnd", "rewardVND"],
  ["thuong", "rewardVND"],
  ["reward", "rewardVND"],
  ["energy", "energy"],
  ["nangluong", "energy"],
  ["ticket", "adTickets"],
  ["tickets", "adTickets"],
  ["adticket", "adTickets"],
  ["level", "level"],
  ["lv", "level"]
]);

const FIELD_LABELS = Object.freeze({
  earnedCoins: "Xu",
  paidGems: "Gem",
  rewardVND: "VNĐ thưởng",
  energy: "Năng lượng",
  adTickets: "Ad Ticket",
  level: "Cấp"
});

function fold(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function formatNumber(value) {
  return Math.max(0, Math.floor(Number(value || 0))).toLocaleString("vi-VN");
}

function parseAdminIds(env = process.env) {
  const sources = [
    env.ADMIN_UID,
    env.ADMIN_UIDS,
    env.ADMIN_TG_ID,
    env.ADMIN_TG_IDS
  ];
  return [...new Set(
    sources
      .flatMap(value => String(value || "").split(/[\s,;|]+/))
      .map(value => value.replace(/[^\d]/g, ""))
      .filter(value => /^\d{5,20}$/.test(value))
  )];
}

function isAdminId(id, env = process.env) {
  return parseAdminIds(env).includes(String(id || "").replace(/[^\d]/g, ""));
}

function cropAliases() {
  const aliases = new Map();
  for (const crop of CROPS) {
    const candidates = [crop.id, crop.name, ...(crop.aliases || [])];
    for (const candidate of candidates) {
      const key = fold(candidate);
      if (key) aliases.set(key, crop.id);
    }
  }
  const extra = {
    corot: "carrot",
    carrotseed: "carrot",
    lua: "wheat",
    luami: "wheat",
    bap: "corn",
    ngo: "corn",
    bapcai: "cabbage",
    cachua: "tomato",
    duahau: "watermelon",
    dua: "pineapple",
    thom: "pineapple",
    nho: "grape",
    co: "grass",
    galaxy: "galaxy"
  };
  for (const [alias, cropId] of Object.entries(extra)) aliases.set(alias, cropId);
  return aliases;
}

const CROP_ALIASES = cropAliases();

function resolveItem(token) {
  const key = fold(token);
  if (!key) return null;
  const field = RESOURCE_ALIASES.get(key);
  if (field) return { kind: "resource", field, label: FIELD_LABELS[field] || field };
  const cropId = CROP_ALIASES.get(key);
  const crop = cropId ? getCrop(cropId) : null;
  if (crop) return { kind: "seed", cropId: crop.id, crop, label: `${crop.icon || "🌱"} ${crop.name}` };
  return null;
}

function cleanUid(value) {
  return String(value || "").replace(/^@/, "").replace(/[^\d]/g, "");
}

function cleanUsername(value) {
  return String(value || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 32);
}

function parseTargetRef(value, fallbackUid = "") {
  const raw = String(value || "").trim();
  if (!raw || ["me", "self", "toi", "minh"].includes(fold(raw))) {
    const uid = cleanUid(fallbackUid);
    return uid ? { kind: "uid", value: uid, display: uid } : null;
  }
  if (/^uid[:=]\d{5,20}$/i.test(raw)) {
    const uid = cleanUid(raw);
    return { kind: "uid", value: uid, display: uid };
  }
  if (/^@?\d{5,20}$/.test(raw)) {
    const uid = cleanUid(raw);
    return { kind: "uid", value: uid, display: uid };
  }
  if (/^@[A-Za-z0-9_]{5,32}$/.test(raw)) {
    const username = cleanUsername(raw);
    return { kind: "username", value: username, display: `@${username}` };
  }
  return null;
}

function findUsersByUsername(db, username) {
  const wanted = cleanUsername(username);
  if (!wanted) return [];
  return Object.values(db?.users || {}).filter(user =>
    cleanUsername(user?.username) === wanted
  );
}

function resolveTargetUser(db, targetRef, { createNumeric = true, username = "" } = {}) {
  if (!targetRef) return { error: "INVALID_TARGET" };
  if (targetRef.kind === "uid") {
    const user = createNumeric
      ? getOrCreateUser(db, targetRef.value, username)
      : findUser(db, targetRef.value);
    return user ? { user } : { error: "TARGET_NOT_FOUND" };
  }
  if (targetRef.kind === "username") {
    const matches = findUsersByUsername(db, targetRef.value);
    if (!matches.length) return { error: "TARGET_NOT_FOUND" };
    if (matches.length > 1) return { error: "TARGET_AMBIGUOUS" };
    ensureUserState(matches[0]);
    return { user: matches[0] };
  }
  return { error: "INVALID_TARGET" };
}

function parseInteger(value, { allowZero = false } = {}) {
  const raw = String(value || "").replace(/[,_\.\s]/g, "");
  if (!/^\d+$/.test(raw)) return null;
  const amount = Number(raw);
  if (!Number.isSafeInteger(amount)) return null;
  if (allowZero ? amount < 0 : amount < 1) return null;
  return amount;
}

function getOrCreateUser(db, uid, username = "") {
  const normalized = cleanUid(uid);
  if (!/^\d{5,20}$/.test(normalized)) return null;
  let user = findUser(db, normalized);
  if (!user) {
    user = createDefaultUser({ id: normalized, telegramId: normalized, username });
    db.users[normalized] = user;
  }
  ensureUserState(user);
  return user;
}

function parseMutation(text, senderId) {
  const parts = String(text || "").trim().split(/\s+/).filter(Boolean);
  const commandToken = parts.shift() || "";
  const command = fold(commandToken.replace(/^\//, "").split("@")[0]);
  const mode = command === "add" ? "add" : (command === "set" ? "set" : "take");

  // Backward compatibility: /add 50000 UID and /delete 50000 UID = reward VND.
  if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^@?\d{5,20}$/.test(parts[1])) {
    const targetRef = parseTargetRef(parts[1], senderId);
    return {
      mode,
      targetRef,
      targetUid: targetRef?.value || "",
      item: { kind: "resource", field: "rewardVND", label: FIELD_LABELS.rewardVND },
      amount: parseInteger(parts[0], { allowZero: mode === "set" }),
      legacy: true
    };
  }

  let targetRef = parseTargetRef(senderId, senderId);
  const first = parts[0] || "";
  if (
    /^@(?:\d{5,20}|[A-Za-z0-9_]{5,32})$/.test(first) ||
    /^uid[:=]\d{5,20}$/i.test(first) ||
    ["me", "self", "toi", "minh"].includes(fold(first))
  ) {
    targetRef = parseTargetRef(parts.shift(), senderId);
  }

  const itemToken = parts.shift();
  const amountToken = parts.shift();
  if (parts.length) return { error: "TOO_MANY_ARGUMENTS" };
  const item = resolveItem(itemToken);
  const amount = parseInteger(amountToken, { allowZero: mode === "set" });
  return {
    mode,
    targetRef,
    targetUid: targetRef?.kind === "uid" ? targetRef.value : "",
    item,
    amount
  };
}

function clampAfter(mode, before, amount, maxValue, minValue = 0) {
  if (mode === "set") return Math.min(maxValue, Math.max(minValue, amount));
  if (mode === "add") return Math.min(maxValue, before + amount);
  return Math.max(minValue, before - amount);
}

function mutationUsage(mode) {
  const command = mode === "take" ? "take" : mode;
  return [
    `Sai cú pháp. Dùng:`,
    `<code>/${command} carrot 477</code>`,
    `<code>/${command} @UID carrot 477</code>`,
    `<code>/${command} @UID xu 6888</code>`,
    `<code>/${command} @UID gem 50</code>`
  ].join("\n");
}

async function executeMutation({ text, senderId, senderUsername = "" }) {
  const parsed = parseMutation(text, senderId);
  if (parsed.error || !parsed.item || parsed.amount === null || !parsed.targetRef) {
    const command = String(text || "").match(/^\/(add|set|take|delete)/i)?.[1]?.toLowerCase() || "add";
    return { ok: false, text: mutationUsage(command === "delete" ? "take" : command) };
  }

  const result = await withDBLock(async db => {
    const resolved = resolveTargetUser(db, parsed.targetRef, {
      createNumeric: true,
      username: parsed.targetRef.kind === "uid" && parsed.targetRef.value === cleanUid(senderId)
        ? senderUsername
        : ""
    });
    if (resolved.error) return { error: resolved.error };
    const user = resolved.user;

    let before;
    let after;
    let itemId;
    if (parsed.item.kind === "seed") {
      const max = 1_000_000;
      before = Math.max(0, Math.floor(safeNumber(user.inventory.seeds[parsed.item.cropId])));
      after = clampAfter(parsed.mode, before, parsed.amount, max, 0);
      user.inventory.seeds[parsed.item.cropId] = after;
      itemId = parsed.item.cropId;
    } else {
      const field = parsed.item.field;
      const min = field === "level" ? 1 : 0;
      const max = MAX_BY_FIELD[field] || Number.MAX_SAFE_INTEGER;
      before = Math.max(min, Math.floor(safeNumber(user[field], min)));
      after = clampAfter(parsed.mode, before, parsed.amount, max, min);
      user[field] = after;
      itemId = field;
    }

    db.transactions.push({
      id: makeId("tx"),
      userId: user.id,
      type: `ADMIN_${parsed.mode.toUpperCase()}_${parsed.item.kind === "seed" ? "SEED" : "RESOURCE"}`,
      detail: {
        adminTelegramId: cleanUid(senderId),
        targetUid: user.id,
        targetUsername: user.username || "",
        itemKind: parsed.item.kind,
        itemId,
        requestedAmount: parsed.amount,
        before,
        after,
        rawCommand: String(text || "").slice(0, 300)
      },
      createdAt: Date.now()
    });

    return { user, before, after };
  });

  if (result.error === "TARGET_NOT_FOUND") {
    return { ok: false, text: "❌ Không tìm thấy username/UID trong dữ liệu game. Người đó cần đăng nhập game ít nhất một lần." };
  }
  if (result.error === "TARGET_AMBIGUOUS") {
    return { ok: false, text: "❌ Username bị trùng trong dữ liệu. Hãy dùng UID số." };
  }
  if (result.error) return { ok: false, text: "❌ UID hoặc username không hợp lệ." };
  const action = parsed.mode === "add" ? "Đã cộng" : (parsed.mode === "set" ? "Đã đặt" : "Đã trừ");
  return {
    ok: true,
    text: [
      `✅ <b>${action} ${escapeHtml(parsed.item.label)}</b>`,
      `Người nhận: <b>${escapeHtml(result.user.username ? `@${result.user.username}` : "-")}</b>`,
      `UID: <code>${escapeHtml(result.user.id)}</code>`,
      `${formatNumber(result.before)} → <b>${formatNumber(result.after)}</b>`
    ].join("\n")
  };
}

async function executeBankCredit({ text, senderId }) {
  const parts = String(text || "").trim().split(/\s+/).filter(Boolean);
  parts.shift();
  const targetRef = parseTargetRef(parts.shift(), "");
  const amount = parseInteger(parts.shift());
  if (!targetRef || amount === null || parts.length) {
    return {
      ok: false,
      text: [
        "Sai cú pháp. Dùng:",
        "<code>/bank @username 79995</code>",
        "<code>/bank @UID 79995</code>"
      ].join("\n")
    };
  }

  const result = await withDBLock(async db => {
    const resolved = resolveTargetUser(db, targetRef, { createNumeric: true });
    if (resolved.error) return { error: resolved.error };
    const user = resolved.user;
    const before = Math.max(0, Math.floor(safeNumber(user.rewardVND)));
    const after = Math.min(MAX_BY_FIELD.rewardVND, before + amount);
    const credited = Math.max(0, after - before);
    user.rewardVND = after;
    db.transactions.push({
      id: makeId("tx"),
      userId: user.id,
      type: "ADMIN_BANK_CREDIT",
      detail: {
        adminTelegramId: cleanUid(senderId),
        targetUid: user.id,
        targetUsername: user.username || "",
        amount: credited,
        requestedAmount: amount,
        before,
        after,
        rawCommand: String(text || "").slice(0, 300)
      },
      createdAt: Date.now()
    });
    return { user, before, after, credited };
  });

  if (result.error === "TARGET_NOT_FOUND") {
    return { ok: false, text: "❌ Không tìm thấy username. Người nhận cần đăng nhập game ít nhất một lần, hoặc dùng UID số." };
  }
  if (result.error === "TARGET_AMBIGUOUS") {
    return { ok: false, text: "❌ Username bị trùng. Hãy dùng UID số." };
  }
  if (result.error) return { ok: false, text: "❌ Người nhận không hợp lệ." };
  return {
    ok: true,
    text: [
      "🏦 <b>ĐÃ CHUYỂN VNĐ THƯỞNG</b>",
      `Người nhận: <b>${escapeHtml(result.user.username ? `@${result.user.username}` : "-")}</b>`,
      `UID: <code>${escapeHtml(result.user.id)}</code>`,
      `Cộng: <b>+${formatNumber(result.credited)}đ</b>`,
      `Số dư: ${formatNumber(result.before)}đ → <b>${formatNumber(result.after)}đ</b>`
    ].join("\n")
  };
}

function parseTargetFromText(text, senderId) {
  const parts = String(text || "").trim().split(/\s+/).slice(1);
  return parseTargetRef(parts[0] || senderId, senderId);
}

function userSummary(user) {
  const seeds = Object.entries(user.inventory?.seeds || {})
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 12)
    .map(([id, count]) => {
      const crop = getCrop(id);
      return `${crop?.icon || "🌱"} ${escapeHtml(crop?.name || id)}: <b>${formatNumber(count)}</b>`;
    });
  return [
    "🔎 <b>TÀI KHOẢN GAME</b>",
    `UID: <code>${escapeHtml(user.id)}</code>`,
    `Telegram: <code>${escapeHtml(user.telegramId)}</code>`,
    `Username: <b>${escapeHtml(user.username ? `@${user.username}` : "-")}</b>`,
    `Xu: <b>${formatNumber(user.earnedCoins)}</b>`,
    `Gem: <b>${formatNumber(user.paidGems)}</b>`,
    `VNĐ: <b>${formatNumber(user.rewardVND)}</b>`,
    `Năng lượng: <b>${formatNumber(user.energy)}</b>`,
    `Cấp: <b>${formatNumber(user.level)}</b>`,
    "",
    "<b>Hạt giống:</b>",
    ...(seeds.length ? seeds : ["Trống"])
  ].join("\n");
}

async function inspectUser({ text, senderId }) {
  const targetRef = parseTargetFromText(text, senderId);
  if (!targetRef) return { ok: false, text: "Sai người dùng. Dùng: <code>/check_uid @username</code> hoặc <code>/check_uid @UID</code>" };
  const db = readDB();
  const resolved = resolveTargetUser(db, targetRef, { createNumeric: false });
  if (resolved.error === "TARGET_AMBIGUOUS") return { ok: false, text: "❌ Username bị trùng. Hãy dùng UID số." };
  if (resolved.error || !resolved.user) return { ok: false, text: "❌ Không tìm thấy người dùng." };
  ensureUserState(resolved.user);
  return { ok: true, text: userSummary(resolved.user) };
}

function resetRotationPurchases(db, categories, itemIds = null) {
  for (const user of Object.values(db.users || {})) {
    ensureUserState(user);
    const purchases = user.shopRotationPurchases;
    if (!purchases || typeof purchases !== "object") continue;
    for (const category of categories) {
      if (!purchases[category] || typeof purchases[category] !== "object") continue;
      if (itemIds?.[category]) {
        for (const itemId of itemIds[category]) delete purchases[category][itemId];
      } else {
        purchases[category] = {};
      }
    }
  }
}

function parseRestock(text) {
  const parts = String(text || "").trim().split(/\s+/).slice(1);
  const target = fold(parts[0]);
  const amount = parseInteger(parts[1]);
  if (!target || amount === null || amount > 100_000 || parts.length !== 2) return null;
  return { target, amount };
}

async function restockShop({ text, senderId }) {
  const parsed = parseRestock(text);
  if (!parsed) {
    return {
      ok: false,
      text: [
        "Sai cú pháp. Dùng:",
        "<code>/restock fruit 50</code>",
        "<code>/restock carrot 50</code>",
        "<code>/restock gear 10</code>",
        "<code>/restock all 20</code>"
      ].join("\n")
    };
  }

  const result = await withDBLock(async db => {
    const rotation = ensureShopRotation(db, Date.now());
    const categories = [];
    const changed = [];
    const itemIds = {};

    const setBucket = (category, ids) => {
      categories.push(category);
      itemIds[category] = ids;
      for (const itemId of ids) {
        if (!rotation[category]?.[itemId]) continue;
        rotation[category][itemId].available = true;
        rotation[category][itemId].stock = parsed.amount;
        changed.push(`${category}:${itemId}`);
      }
    };

    if (["fruit", "seed", "seeds", "hat", "hatgiong"].includes(parsed.target)) {
      setBucket("seeds", Object.keys(rotation.seeds || {}));
    } else if (["gear", "gears", "dungcu"].includes(parsed.target)) {
      setBucket("gears", Object.keys(rotation.gears || {}));
    } else if (["all", "tatca"].includes(parsed.target)) {
      setBucket("seeds", Object.keys(rotation.seeds || {}));
      setBucket("gears", Object.keys(rotation.gears || {}));
    } else {
      const cropId = CROP_ALIASES.get(parsed.target);
      const crop = cropId ? getCrop(cropId) : null;
      const itemId = crop?.shop?.itemId;
      if (!itemId || !rotation.seeds?.[itemId]) return { error: "UNKNOWN_RESTOCK_TARGET" };
      setBucket("seeds", [itemId]);
    }

    resetRotationPurchases(db, categories, itemIds);
    db.transactions.push({
      id: makeId("tx"),
      userId: `admin:${cleanUid(senderId)}`,
      type: "ADMIN_RESTOCK_SHOP",
      detail: {
        adminTelegramId: cleanUid(senderId),
        target: parsed.target,
        stock: parsed.amount,
        changed,
        rotationWindowId: rotation.windowId
      },
      createdAt: Date.now()
    });
    return { changed, windowId: rotation.windowId };
  });

  if (result.error) return { ok: false, text: "❌ Không tìm thấy loại cây cần restock." };
  return {
    ok: true,
    text: [
      `✅ Đã restock <b>${result.changed.length}</b> mặt hàng, mỗi mặt hàng <b>${formatNumber(parsed.amount)}</b> lượt mua.`,
      `Đợt: <code>${result.windowId}</code>`,
      "Tài khoản admin được bỏ qua khóa cấp để kiểm tra mua hàng; người chơi thường vẫn cần đủ cấp và số dư."
    ].join("\n")
  };
}

async function rerollShop({ senderId }) {
  const result = await withDBLock(async db => {
    db.shopRotation = {};
    for (const user of Object.values(db.users || {})) {
      ensureUserState(user);
      user.shopRotationPurchases = { windowId: -1, seeds: {}, gears: {} };
    }
    const rotation = ensureShopRotation(db, Date.now());
    db.transactions.push({
      id: makeId("tx"),
      userId: `admin:${cleanUid(senderId)}`,
      type: "ADMIN_REROLL_SHOP",
      detail: { adminTelegramId: cleanUid(senderId), rotationWindowId: rotation.windowId },
      createdAt: Date.now()
    });
    return rotation;
  });
  return {
    ok: true,
    text: `✅ Đã roll lại Seed/Gear Shop.\nĐợt: <code>${result.windowId}</code>`
  };
}

function adminHelp() {
  return [
    "🛠 <b>ADMIN BLOOM GARDEN</b>",
    "",
    "<b>Chuyển VNĐ thưởng:</b>",
    "<code>/bank @username 79995</code>",
    "<code>/bank @UID 79995</code>",
    "",
    "<b>Cộng vào tài khoản mình:</b>",
    "<code>/add carrot 477</code>",
    "<code>/add xu 6888</code>",
    "",
    "<b>Cộng cho người khác:</b>",
    "<code>/add @username carrot 477</code>",
    "<code>/add @UID tele 6888</code>  (tele = Xu)",
    "<code>/add @username gem 50</code>",
    "<code>/add @username vnd 50000</code>",
    "",
    "<b>Trừ / đặt chính xác:</b>",
    "<code>/take @username carrot 10</code>",
    "<code>/set @UID xu 1000</code>",
    "",
    "<b>Shop:</b>",
    "<code>/restock fruit 50</code>",
    "<code>/restock grape 36</code>",
    "<code>/restock gear 10</code>",
    "<code>/reroll_shop</code>",
    "",
    "<b>Kiểm tra:</b>",
    "<code>/check_uid @username</code>",
    "<code>/inventory @UID</code>",
    "<code>/pending</code>"
  ].join("\n");
}

module.exports = {
  parseAdminIds,
  isAdminId,
  resolveItem,
  parseMutation,
  executeMutation,
  executeBankCredit,
  inspectUser,
  restockShop,
  rerollShop,
  adminHelp,
  _test: {
    fold,
    cleanUid,
    cleanUsername,
    parseTargetRef,
    findUsersByUsername,
    resolveTargetUser,
    parseInteger,
    CROP_ALIASES,
    getOrCreateUser
  }
};
