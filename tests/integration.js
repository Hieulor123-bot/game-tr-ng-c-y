"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bloom-garden-test-"));
const DB_PATH = path.join(TEMP_DIR, "db.json");

Object.assign(process.env, {
  NODE_ENV: "test",
  DEV_AUTH: "true",
  JWT_SECRET: "test-jwt-secret-very-long-and-safe-2026",
  JWT_EXPIRES_IN: "1h",
  ADMIN_KEY: "test-admin-key-long-enough-2026",
  ADMIN_TG_ID: "999999999",
  AD_PROVIDER_SECRET: "test-ad-provider-secret-long-enough-2026",
  DISABLE_TELEGRAM_BOT: "true",
  DB_PATH,
  CORS_ORIGINS: "http://localhost",
  API_RATE_LIMIT_PER_MINUTE: "10000",
  BOT_TOKEN: "put_test_token"
});
process.chdir(ROOT);

const { createApp } = require("../server/index");
const { readDB, writeDB, blankDB, getDBPath } = require("../server/systems/db");
const { createDefaultUser } = require("../server/systems/auth");
const { processSuccessfulPayment, validatePreCheckout } = require("../server/systems/starsSystem");
const { verifyTelegramInitData } = require("../server/systems/telegramAuth");
const { getFruitXP } = require("../server/systems/xpSystem");
const { CROPS } = require("../server/config/crops");
const { createWithdrawRequest, approveWithdraw, rejectWithdraw } = require("../server/systems/walletSystem");
const { ensureShopRotation } = require("../server/systems/shopRotation");

function forceOffer(db, category, itemId, stock = 99) {
  const rotation = ensureShopRotation(db);
  rotation[category][itemId] = { available: true, stock, chance: 1 };
}

writeDB(blankDB());
const app = createApp();
const server = app.listen(0, "127.0.0.1");
const listening = new Promise((resolve, reject) => {
  server.once("listening", resolve);
  server.once("error", reject);
});

function action(prefix = "act") {
  return `${prefix}_${crypto.randomBytes(10).toString("hex")}`;
}

async function api(pathname, { method = "GET", token, body, headers = {} } = {}) {
  const port = server.address().port;
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: response.status, body: data, headers: response.headers };
}

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error.stack || String(error) });
    console.error(`FAIL ${name}\n${error.stack || error}`);
  }
}

function oldAccount(user, overrides = {}) {
  Object.assign(user, {
    level: 100,
    createdAt: Date.now() - 10 * 24 * 60 * 60 * 1000,
    energy: 100_000,
    earnedCoins: 100_000_000_000,
    paidGems: 10_000,
    rewardVND: 1_000_000,
    adTickets: 100,
    ...overrides
  });
}

function makeTelegramInitData(user, authDate = Math.floor(Date.now() / 1000), token = "123:test-token") {
  const params = new URLSearchParams({ auth_date: String(authDate), query_id: "AA-test", user: JSON.stringify(user) });
  const dataCheck = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  const hash = crypto.createHmac("sha256", secret).update(dataCheck).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

(async () => {
  await listening;
  let token;

  await test("health and static client", async () => {
    const health = await api("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.version, "8.3.0-alpha.1");
    const page = await api("/");
    assert.equal(page.status, 200);
    assert.match(page.body.raw, /Bloom Garden 3D/);
  });

  await test("same-origin CORS allowed and foreign origin blocked", async () => {
    const port = server.address().port;
    const same = await api("/api/health", { headers: { Origin: `http://127.0.0.1:${port}` } });
    assert.equal(same.status, 200);
    const evil = await api("/api/health", { headers: { Origin: "https://evil.example" } });
    assert.equal(evil.status, 403);
    assert.equal(evil.body.error, "CORS_NOT_ALLOWED");
  });

  await test("dev auth issues usable JWT", async () => {
    const response = await api("/api/auth", { method: "POST", body: {} });
    assert.equal(response.status, 200);
    assert.ok(response.body.token);
    token = response.body.token;
    const me = await api("/api/game/me", { token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.id, "dev_user");
  });

  await test("sensitive endpoints require JWT", async () => {
    for (const endpoint of ["/api/gears/inventory", "/api/shop", "/api/wallet", "/api/farm/state", "/api/tasks"]) {
      const response = await api(endpoint);
      assert.equal(response.status, 401, endpoint);
    }
  });

  await test("asset manifest matches unified crop registry", async () => {
    const response = await api("/assets/crops/crops.json");
    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body.crops));
    assert.deepEqual(
      [...response.body.crops.map(item => item.id)].sort(),
      [...CROPS.map(item => item.id)].sort()
    );
  });

  await test("gear API ignores forged body userId", async () => {
    const db = readDB();
    oldAccount(db.users.dev_user, { paidGems: 100 });
    db.users.victim = createDefaultUser({ id: "victim", telegramId: "222222222", username: "victim" });
    oldAccount(db.users.victim, { paidGems: 100 });
    forceOffer(db, "gears", "heavy_water_can");
    writeDB(db);

    const response = await api("/api/gears/buy", {
      method: "POST",
      token,
      body: { action_id: action("gear"), gearId: "heavy_water_can", userId: "victim" }
    });
    assert.equal(response.status, 200);
    const after = readDB();
    assert.equal(after.users.dev_user.paidGems, 85);
    assert.equal(after.users.victim.paidGems, 100);
  });

  await test("every canonical crop can be planted, ripened, and harvested", async () => {
    const db = readDB();
    const user = db.users.dev_user;
    oldAccount(user);
    user.garden = [];
    user.inventory.seeds = Object.fromEntries(CROPS.map(crop => [crop.id, 2]));
    writeDB(db);

    for (let index = 0; index < CROPS.length; index += 1) {
      const crop = CROPS[index];
      const plotId = `plot_${index + 1}`;
      const planted = await api("/api/farm/plant", {
        method: "POST", token,
        body: { action_id: action("plant"), plotId, seedType: crop.id }
      });
      assert.equal(planted.status, 200, `${crop.id}: ${JSON.stringify(planted.body)}`);

      const current = readDB();
      const plot = current.users.dev_user.garden.find(item => item.id === plotId);
      plot.plantedAt = Date.now() - 10_000;
      plot.growMs = 1;
      plot.status = "growing";
      plot.fruits = [];
      writeDB(current);

      const harvested = await api("/api/farm/harvest", {
        method: "POST", token,
        body: { action_id: action("harvest"), plotId }
      });
      assert.equal(harvested.status, 200, `${crop.id}: ${JSON.stringify(harvested.body)}`);
      assert.ok(harvested.body.storedValue > 0, crop.id);
      assert.ok(harvested.body.fruits.every(fruit => fruit.seedType === crop.id), crop.id);
      const clean = readDB();
      clean.users.dev_user.inventory.produce = {};
      writeDB(clean);
    }
  });

  await test("old crop aliases migrate to canonical IDs", async () => {
    const db = readDB();
    db.users.dev_user.inventory.seeds.galaxy_tree = 2;
    db.users.dev_user.inventory.seeds.dragon_fruit = 1;
    writeDB(db);
    const state = await api("/api/farm/state", { token });
    assert.equal(state.status, 200);
    assert.ok(state.body.inventory.seeds.galaxy >= 2);
    assert.ok(state.body.inventory.seeds.dragon_tree >= 1);
    assert.equal(state.body.inventory.seeds.galaxy_tree, undefined);
  });

  await test("shop purchase is server authoritative and purchased seed is plantable", async () => {
    const db = readDB();
    oldAccount(db.users.dev_user);
    db.users.dev_user.garden = [];
    forceOffer(db, "seeds", "carrot_seed_pack");
    writeDB(db);

    const bought = await api("/api/shop/buy", {
      method: "POST", token,
      body: { action_id: action("shop"), itemId: "carrot_seed_pack", times: 1 }
    });
    assert.equal(bought.status, 200, JSON.stringify(bought.body));
    assert.ok(bought.body.inventory.seeds.carrot >= 1);

    const planted = await api("/api/farm/plant", {
      method: "POST", token,
      body: { action_id: action("plant"), plotId: "plot_1", seedType: "carrot" }
    });
    assert.equal(planted.status, 200, JSON.stringify(planted.body));
  });

  await test("shop and exchange reject fractional repeat counts", async () => {
    const shop = await api("/api/shop/buy", {
      method: "POST", token,
      body: { action_id: action("shopfrac"), itemId: "grass_seed_pack", times: 1.9 }
    });
    assert.equal(shop.status, 400);
    assert.equal(shop.body.error, "INVALID_BUY_TIMES");
    const exchange = await api("/api/wallet/exchange", {
      method: "POST", token,
      body: { action_id: action("exchangefrac"), times: 1.5 }
    });
    assert.equal(exchange.status, 400);
    assert.equal(exchange.body.error, "INVALID_EXCHANGE_TIMES");
  });

  await test("weighted fruit, Heavy Water, and single-fruit harvest are linked", async () => {
    let db = readDB();
    oldAccount(db.users.dev_user);
    db.users.dev_user.garden = [];
    db.users.dev_user.inventory.seeds.carrot = 2;
    db.users.dev_user.gears.heavy_water_can = 2;
    writeDB(db);

    await api("/api/farm/plant", {
      method: "POST", token,
      body: { action_id: action("plant"), plotId: "plot_1", seedType: "carrot" }
    });
    db = readDB();
    const plot = db.users.dev_user.garden.find(item => item.id === "plot_1");
    plot.plantedAt = Date.now() - 10_000;
    plot.growMs = 1;
    plot.status = "growing";
    writeDB(db);

    const state = await api("/api/weight/state", { token });
    const ready = state.body.garden.find(item => item.id === "plot_1");
    const fruit = ready.fruits[0];
    assert.ok(fruit.weightKg > 0 && fruit.valueCoins > 0);

    const watered = await api("/api/gears/apply/heavy-water", {
      method: "POST", token,
      body: { action_id: action("water"), plotId: "plot_1", fruitId: fruit.id }
    });
    assert.ok([200, 400].includes(watered.status), JSON.stringify(watered.body));
    if (watered.status === 200) {
      assert.ok(watered.body.updatedFruit.weightKg > fruit.weightKg);
      assert.equal(watered.body.gears.heavy_water_can, 1);
    } else {
      assert.equal(watered.body.error, "MAX_WEIGHT_CAP");
    }

    const harvested = await api("/api/weight/harvest-fruit", {
      method: "POST", token,
      body: { action_id: action("fruit"), plotId: "plot_1", fruitId: fruit.id }
    });
    assert.equal(harvested.status, 200, JSON.stringify(harvested.body));
    assert.equal(harvested.body.gained, 0);
    assert.ok(harvested.body.harvestedFruit.valueCoins > 0);
  });

  await test("partial and all-fruit harvest use the same XP-per-fruit rule", async () => {
    const strawberry = CROPS.find(crop => crop.id === "strawberry");
    assert.equal(getFruitXP(strawberry, 3), getFruitXP(strawberry, 1) * 3);
    assert.ok(getFruitXP(strawberry, 1) > 0);
  });

  await test("fake ad claim fails; provider-verified event can be claimed once", async () => {
    const fake = await api("/api/ads/claim-ticket", {
      method: "POST", token,
      body: { action_id: action("ad"), eventId: "fake_event_12345" }
    });
    assert.equal(fake.status, 403);

    const callback = await api("/api/ads/provider-callback", {
      method: "POST",
      headers: { "x-ad-provider-secret": process.env.AD_PROVIDER_SECRET },
      body: { userId: "dev_user", eventId: "provider_event_12345", provider: "test" }
    });
    assert.equal(callback.status, 200);

    const claim = await api("/api/ads/claim-ticket", {
      method: "POST", token,
      body: { action_id: action("ad"), eventId: "provider_event_12345" }
    });
    assert.equal(claim.status, 200);

    const duplicate = await api("/api/ads/claim-ticket", {
      method: "POST", token,
      body: { action_id: action("ad"), eventId: "provider_event_12345" }
    });
    assert.notEqual(duplicate.status, 200);
  });

  await test("OTP verification creates a user and returns JWT", async () => {
    const telegramId = "123456789";
    const code = "654321";
    const db = readDB();
    db.loginOtps[telegramId] = {
      codeHash: crypto.createHmac("sha256", process.env.JWT_SECRET).update(`${telegramId}:${code}`).digest("hex"),
      expiresAt: Date.now() + 300_000,
      attempts: 0,
      createdAt: Date.now()
    };
    writeDB(db);
    const response = await api("/api/otp/verify", { method: "POST", body: { telegramId, code } });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.ok(response.body.token);
    assert.equal(response.body.user.telegramId, telegramId);
  });

  await test("Telegram initData validation rejects stale/tampered data", async () => {
    const botToken = "123:test-token";
    const valid = makeTelegramInitData({ id: 123456789, username: "tester" }, undefined, botToken);
    assert.equal(verifyTelegramInitData(valid, botToken).id, 123456789);
    const tampered = valid.replace("tester", "hacker");
    assert.equal(verifyTelegramInitData(tampered, botToken), null);
    const stale = makeTelegramInitData({ id: 123456789 }, Math.floor(Date.now() / 1000) - 7200, botToken);
    assert.equal(verifyTelegramInitData(stale, botToken), null);
  });

  await test("Telegram Stars payment is idempotent even with a second charge ID", async () => {
    const db = readDB();
    oldAccount(db.users.dev_user, { paidGems: 100 });
    db.starInvoices.push({
      id: "stars_test", payload: "bloom:stars_test:nonce", userId: "dev_user", telegramId: "dev_user",
      packId: "gems_100", stars: 10, gems: 100, status: "created",
      createdAt: Date.now(), expiresAt: Date.now() + 3_600_000
    });
    writeDB(db);

    const checkout = { id: "pre_1", invoice_payload: "bloom:stars_test:nonce", currency: "XTR", total_amount: 10, from: { id: "dev_user" } };
    assert.equal((await validatePreCheckout(checkout)).ok, true);
    assert.equal((await validatePreCheckout({ ...checkout, id: "pre_2" })).ok, true);

    const basePayment = { provider_payment_charge_id: "provider", invoice_payload: checkout.invoice_payload, currency: "XTR", total_amount: 10 };
    const first = await processSuccessfulPayment({ fromId: "dev_user", payment: { ...basePayment, telegram_payment_charge_id: "charge_1" } });
    assert.equal(first.ok, true);
    const second = await processSuccessfulPayment({ fromId: "dev_user", payment: { ...basePayment, telegram_payment_charge_id: "charge_2" } });
    assert.equal(second.ok, true);
    assert.equal(second.duplicate, true);
    assert.equal(readDB().users.dev_user.paidGems, 200);
  });

  await test("withdraw policy is identical for web/bot service and reject refunds the full cost once", async () => {
    const db = readDB();
    const user = db.users.dev_user;
    oldAccount(user, { rewardVND: 200_000, level: 10 });
    const before = user.rewardVND;
    const created = createWithdrawRequest({
      db, user, amountVND: 52_000, method: "bank",
      accountInfo: { bankName: "TPBank", account: "0123456789", name: "NGUYEN VAN A" },
      source: "telegram_bot", actionId: action("bot")
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const totalCost = created.body.withdraw.totalCost;
    assert.equal(user.rewardVND, before - totalCost);

    const rejected = rejectWithdraw(db, created.body.withdraw.id, "test_admin");
    assert.equal(rejected.status, 200);
    assert.equal(user.rewardVND, before);
    const again = rejectWithdraw(db, created.body.withdraw.id, "test_admin");
    assert.equal(again.status, 409);
    assert.equal(user.rewardVND, before);
    writeDB(db);
  });

  await test("withdraw approval is idempotent and admin API is protected", async () => {
    let db = readDB();
    oldAccount(db.users.dev_user, { rewardVND: 200_000, level: 10 });
    const created = createWithdrawRequest({
      db, user: db.users.dev_user, amountVND: 52_000, method: "momo",
      accountInfo: { account: "0912345678", name: "NGUYEN VAN B", bankName: "MOMO" }, source: "web"
    });
    assert.equal(created.status, 200);
    writeDB(db);

    const forbidden = await api(`/api/admin/withdraws/${created.body.withdraw.id}/approve`, { method: "POST", body: {} });
    assert.equal(forbidden.status, 403);
    const approved = await api(`/api/admin/withdraws/${created.body.withdraw.id}/approve`, {
      method: "POST", headers: { "x-admin-key": process.env.ADMIN_KEY }, body: { note: "done" }
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const duplicate = await api(`/api/admin/withdraws/${created.body.withdraw.id}/approve`, {
      method: "POST", headers: { "x-admin-key": process.env.ADMIN_KEY }, body: {}
    });
    assert.equal(duplicate.status, 409);
  });

  await test("exchange response updates compatibility fields and task progress is server-side", async () => {
    const db = readDB();
    oldAccount(db.users.dev_user, { exchangeToday: 0, lastExchangeDate: "", adTickets: 10, earnedCoins: 10_000_000_000 });
    writeDB(db);
    const exchange = await api("/api/wallet/exchange", {
      method: "POST", token,
      body: { action_id: action("exchange"), times: 1 }
    });
    assert.equal(exchange.status, 200, JSON.stringify(exchange.body));
    assert.equal(exchange.body.earnedCoins, exchange.body.wallet.earnedCoins);
    assert.equal(exchange.body.rewardVND, exchange.body.wallet.rewardVND);

    const tasks = await api("/api/tasks", { token });
    assert.equal(tasks.status, 200);
    const exchangeTask = tasks.body.tasks.find(item => item.id === "exchange");
    assert.ok(exchangeTask.now >= 1);
    const claimed = await api("/api/tasks/claim", {
      method: "POST", token,
      body: { action_id: action("task"), taskId: "exchange" }
    });
    assert.equal(claimed.status, 200, JSON.stringify(claimed.body));
  });

  await test("VIP purchase is authenticated and updates Gem/energy state", async () => {
    const db = readDB();
    oldAccount(db.users.dev_user, { paidGems: 1000 });
    writeDB(db);
    const response = await api("/api/vip/buy", {
      method: "POST", token,
      body: { action_id: action("vip"), tierId: "garden_pass", userId: "victim" }
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.vip.active, true);
    assert.equal(response.body.paidGems, 900);
  });

  await test("duplicate action replays the first response without a second economy mutation", async () => {
    const setup = readDB();
    setup.users.dev_user.inventory.produce = {};
    forceOffer(setup, "seeds", "carrot_seed_pack");
    writeDB(setup);
    const id = action("dup");
    const first = await api("/api/shop/buy", {
      method: "POST", token,
      body: { action_id: id, itemId: "carrot_seed_pack", times: 1 }
    });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const afterFirst = readDB().users.dev_user;
    const firstState = {
      coins: afterFirst.earnedCoins,
      seeds: Number(afterFirst.inventory.seeds.carrot || 0),
      purchases: Number(afterFirst.shopRotationPurchases?.seeds?.carrot_seed_pack || 0)
    };
    const second = await api("/api/shop/buy", {
      method: "POST", token,
      body: { action_id: id, itemId: "carrot_seed_pack", times: 1 }
    });
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.headers.get("x-idempotent-replay"), "true");
    assert.deepEqual(second.body, first.body);
    const after = readDB().users.dev_user;
    assert.deepEqual({
      coins: after.earnedCoins,
      seeds: Number(after.inventory.seeds.carrot || 0),
      purchases: Number(after.shopRotationPurchases?.seeds?.carrot_seed_pack || 0)
    }, firstState);
  });

  await test("25 simultaneous identical buys can mutate the economy only once", async () => {
    const db = readDB();
    const user = db.users.dev_user;
    oldAccount(user);
    user.inventory.seeds = {};
    user.inventory.produce = {};
    user.shopRotationPurchases = {};
    forceOffer(db, "seeds", "carrot_seed_pack", 25);
    writeDB(db);

    const id = action("parallel-dup");
    const responses = await Promise.all(Array.from({ length: 25 }, () => api("/api/shop/buy", {
      method: "POST", token,
      body: { action_id: id, itemId: "carrot_seed_pack", times: 1 }
    })));
    assert.ok(responses.some(response => response.status === 200));
    for (const response of responses) {
      assert.ok([200, 409].includes(response.status), JSON.stringify(response.body));
      if (response.status === 409) assert.equal(response.body.error, "DUPLICATE_ACTION");
    }

    const after = readDB();
    const afterUser = after.users.dev_user;
    assert.equal(Number(afterUser.shopRotationPurchases?.seeds?.carrot_seed_pack || 0), 1);
    assert.ok(Number(afterUser.inventory.seeds.carrot || 0) > 0);
    assert.equal(Object.values(after.actions || {}).filter(entry => entry.actionId === id).length, 1);
  });

  await test("full bag blocks seed purchase without consuming coins or rotation stock", async () => {
    const db = readDB();
    const user = db.users.dev_user;
    oldAccount(user);
    user.inventory.seeds = {};
    user.inventory.produce = {
      carrot: Array.from({ length: 40 }, (_, index) => ({
        id: `bag_${index}`,
        seedType: "carrot",
        weightKg: 0.5,
        valueCoins: 999999999,
        harvestedAt: Date.now()
      }))
    };
    user.shopRotationPurchases = {};
    forceOffer(db, "seeds", "carrot_seed_pack", 5);
    const coinsBefore = user.earnedCoins;
    writeDB(db);

    const response = await api("/api/shop/buy", {
      method: "POST", token,
      body: { action_id: action("bagshop"), itemId: "carrot_seed_pack", times: 1 }
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.error, "BAG_FULL");
    const after = readDB().users.dev_user;
    assert.equal(after.earnedCoins, coinsBefore);
    assert.equal(Number(after.shopRotationPurchases?.seeds?.carrot_seed_pack || 0), 0);
  });

  await test("single-fruit endpoint cannot exceed the 40-slot bag", async () => {
    const db = readDB();
    const user = db.users.dev_user;
    user.garden = [];
    const fruitId = "capacity_guard_fruit";
    user.garden.push({
      id: "plot_1", seedType: "carrot", plantedAt: Date.now() - 10000, growMs: 1,
      status: "fruit_ready", mutation: null, gearEffects: null, harvestCount: 0,
      fruits: [{ id: fruitId, seedType: "carrot", weightKg: 0.5, valueCoins: 40, status: "ready", spawnedAt: Date.now() - 1000 }]
    });
    writeDB(db);
    const response = await api("/api/weight/harvest-fruit", {
      method: "POST", token,
      body: { action_id: action("capacity"), plotId: "plot_1", fruitId }
    });
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.error, "BAG_FULL");
    const after = readDB().users.dev_user;
    assert.equal(after.inventory.produce.carrot.length, 40);
    assert.equal(after.garden.find(plot => plot.id === "plot_1").fruits[0].status, "ready");
  });

  await test("reusing an action id with a different payload is rejected", async () => {
    const db = readDB();
    const user = db.users.dev_user;
    user.inventory.produce = {};
    user.inventory.seeds = {};
    user.shopRotationPurchases = {};
    forceOffer(db, "seeds", "carrot_seed_pack", 5);
    writeDB(db);
    const id = action("payload");
    const first = await api("/api/shop/buy", {
      method: "POST", token,
      body: { action_id: id, itemId: "carrot_seed_pack", times: 1 }
    });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const conflict = await api("/api/shop/buy", {
      method: "POST", token,
      body: { action_id: id, itemId: "carrot_seed_pack", times: 2 }
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.error, "ACTION_ID_PAYLOAD_CONFLICT");
  });

  await test("sell price is recalculated server-side and duplicate fruit ids are removed", async () => {
    const db = readDB();
    db.users.dev_user.inventory.seeds = {};
    db.users.dev_user.inventory.produce = {
      carrot: [
        { id: "forged", weightKg: 999999, valueCoins: 999999999999, harvestedAt: Date.now() },
        { id: "forged", weightKg: 1, valueCoins: 999999999999, harvestedAt: Date.now() }
      ]
    };
    writeDB(db);
    const preview = await api("/api/sell/preview", { token });
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.summary.totalCount, 1);
    assert.equal(preview.body.summary.totalWeightKg, 3.5);
    assert.equal(preview.body.summary.totalCoins, 280);
  });

  await test("corrupt DB recovers from backup", async () => {
    const before = readDB();
    before.recoveryMarker = "good";
    writeDB(before);
    const next = readDB();
    next.recoveryMarker = "latest";
    writeDB(next); // backup now contains marker=good
    fs.writeFileSync(getDBPath(), "{corrupt", "utf8");
    const recovered = readDB();
    assert.equal(recovered.recoveryMarker, "good");
  });

  await new Promise(resolve => server.close(resolve));
  const report = {
    version: "8.3.0-alpha.1",
    ok: results.every(item => item.ok),
    passed: results.filter(item => item.ok).length,
    failed: results.filter(item => !item.ok).length,
    results
  };
  fs.writeFileSync(path.join(ROOT, "qa", "TEST_RESULTS.json"), JSON.stringify(report, null, 2));
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  if (!report.ok) process.exitCode = 1;
})().catch(async error => {
  console.error(error);
  await new Promise(resolve => server.close(resolve));
  process.exitCode = 1;
});
