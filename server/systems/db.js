"use strict";
const fs = require("fs");
const path = require("path");
const { Mutex } = require("async-mutex");
const { getRequestContext } = require("./requestContext");

const DEFAULT_DB_PATH = path.join(__dirname, "../data/db.json");
const dbMutex = new Mutex();
const DEFAULT_MAX_TRANSACTIONS = 10_000;
const DEFAULT_MAX_STAR_INVOICES = 3_000;
const DEFAULT_MAX_AD_EVENTS = 5_000;
const DEFAULT_MAX_ACTIONS = 50_000;
const ACTION_TTL_MS = 24 * 60 * 60 * 1000;

function getDBPath() {
  return path.resolve(process.env.DB_PATH || DEFAULT_DB_PATH);
}

function blankDB() {
  return {
    schemaVersion: 3,
    users: {},
    transactions: [],
    actions: {},
    withdraws: [],
    topups: [],
    starInvoices: [],
    processedPayments: {},
    loginOtps: {},
    shopStock: {},
    shopRotation: {},
    adRewardEvents: {}
  };
}

function ensureDBShape(db) {
  const base = blankDB();
  const out = db && typeof db === "object" ? db : {};
  for (const [key, value] of Object.entries(base)) {
    if (out[key] === undefined || out[key] === null) out[key] = value;
  }
  if (!out.users || typeof out.users !== "object" || Array.isArray(out.users)) out.users = {};
  if (!Array.isArray(out.transactions)) out.transactions = [];
  if (!out.actions || typeof out.actions !== "object" || Array.isArray(out.actions)) out.actions = {};
  if (!Array.isArray(out.withdraws)) out.withdraws = [];
  if (!Array.isArray(out.topups)) out.topups = [];
  if (!Array.isArray(out.starInvoices)) out.starInvoices = [];
  if (!out.processedPayments || typeof out.processedPayments !== "object" || Array.isArray(out.processedPayments)) out.processedPayments = {};
  if (!out.loginOtps || typeof out.loginOtps !== "object" || Array.isArray(out.loginOtps)) out.loginOtps = {};
  if (!out.shopStock || typeof out.shopStock !== "object" || Array.isArray(out.shopStock)) out.shopStock = {};
  if (!out.shopRotation || typeof out.shopRotation !== "object" || Array.isArray(out.shopRotation)) out.shopRotation = {};
  if (!out.adRewardEvents || typeof out.adRewardEvents !== "object" || Array.isArray(out.adRewardEvents)) out.adRewardEvents = {};
  out.schemaVersion = 3;
  return out;
}

function ensureDBFile() {
  const dbPath = getDBPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  if (!fs.existsSync(dbPath) && !fs.existsSync(dbPath + ".bak")) {
    fs.writeFileSync(dbPath, JSON.stringify(blankDB(), null, 2), "utf8");
  }
  return dbPath;
}

function decode(text) {
  const value = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (!value || typeof value.users !== "object" || !value.users || Array.isArray(value.users))
    throw new Error("INVALID_DB_SHAPE");
  return ensureDBShape(value);
}

function readDB() {
  const dbPath = ensureDBFile();
  try {
    const text = fs.readFileSync(dbPath, "utf8").replace(/^\uFEFF/, "");
    return decode(text);
  } catch (err) {
    const backup = dbPath + ".bak";
    if (fs.existsSync(backup)) {
      const recovered = decode(fs.readFileSync(backup, "utf8"));
      writeDB(recovered, { skipBackup: true });
      return recovered;
    }
    throw new Error(`DB_READ_FAILED: ${err.message}`);
  }
}

function boundedInteger(value, fallback, min = 100, max = 1_000_000) {
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function trimArray(array, maxItems) {
  if (!Array.isArray(array) || array.length <= maxItems) return false;
  array.splice(0, array.length - maxItems);
  return true;
}

function pruneDB(db) {
  let changed = false;
  changed = trimArray(
    db.transactions,
    boundedInteger(process.env.DB_MAX_TRANSACTIONS, DEFAULT_MAX_TRANSACTIONS, 1_000)
  ) || changed;
  // Keep all charge records and pending invoices for reconciliation.
  const limit=boundedInteger(process.env.DB_MAX_STAR_INVOICES,DEFAULT_MAX_STAR_INVOICES,500);
  if(db.starInvoices.length>limit){
    let remaining=db.starInvoices.length-limit;
    db.starInvoices=db.starInvoices.filter(i=>{
      if(remaining>0 && ["failed","expired","cancelled"].includes(i.status) && !i.telegramPaymentChargeId){
        remaining--;changed=true;return false;
      }
      return true;
    });
  }

  const adEntries = Object.entries(db.adRewardEvents || {});
  const maxAdEvents = boundedInteger(process.env.DB_MAX_AD_EVENTS, DEFAULT_MAX_AD_EVENTS, 1_000);
  if (adEntries.length > maxAdEvents) {
    adEntries
      .sort((a, b) => Number(a[1]?.verifiedAt || a[1]?.claimedAt || 0) - Number(b[1]?.verifiedAt || b[1]?.claimedAt || 0))
      .slice(0, adEntries.length - maxAdEvents)
      .forEach(([key]) => { delete db.adRewardEvents[key]; });
    changed = true;
  }

  const now = Date.now();
  const actionEntries = Object.entries(db.actions || {});
  for (const [key, action] of actionEntries) {
    if (now - Number(action?.createdAt || 0) > ACTION_TTL_MS) {
      delete db.actions[key];
      changed = true;
    }
  }
  const retainedActions = Object.entries(db.actions || {});
  const maxActions = boundedInteger(process.env.DB_MAX_ACTIONS, DEFAULT_MAX_ACTIONS, 1_000);
  if (retainedActions.length > maxActions) {
    retainedActions
      .sort((a, b) => Number(a[1]?.createdAt || 0) - Number(b[1]?.createdAt || 0))
      .slice(0, retainedActions.length - maxActions)
      .forEach(([key]) => { delete db.actions[key]; });
    changed = true;
  }

  for (const [key, otp] of Object.entries(db.loginOtps || {})) {
    if (Number(otp?.expiresAt || 0) < now) {
      delete db.loginOtps[key];
      changed = true;
    }
  }
  return changed;
}

function serializeDB(db) {
  // Compact JSON substantially reduces heap pressure and synchronous disk I/O.
  return JSON.stringify(ensureDBShape(db));
}

function writeDB(db, options = {}) {
  const dbPath = ensureDBFile();
  const normalized = ensureDBShape(db);
  const tmpPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
  const backup = dbPath + ".bak";
  const json = typeof options.serialized === "string" ? options.serialized : serializeDB(normalized);

  if (!options.skipBackup && fs.existsSync(dbPath)) {
    const previous = fs.readFileSync(dbPath, "utf8");
    decode(previous);
    fs.writeFileSync(backup + ".tmp", previous, {mode:0o600});
    fs.renameSync(backup + ".tmp", backup);
    const day = new Date().toISOString().slice(0,10);
    const dir = dbPath + ".daily";
    const file = path.join(dir,day + ".json");
    if (!fs.existsSync(file)) {
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      fs.copyFileSync(backup,file+".tmp");
      fs.renameSync(file+".tmp",file);
      for (const old of fs.readdirSync(dir).filter(n=>/^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().slice(0,-14))
        fs.unlinkSync(path.join(dir,old));
    }
  }

  const fd = fs.openSync(tmpPath, "w", 0o600);
  try {
    fs.writeFileSync(fd, json, "utf8");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  try {
    fs.renameSync(tmpPath, dbPath);
  } catch (error) {
    fs.rmSync(tmpPath,{force:true});
    throw error;
  }
}

function resultIsSuccessful(result) {
  const status = Number(result?.status);
  return Number.isInteger(status) && status >= 200 && status < 400;
}

function commitRequestAction(db, result) {
  const context = getRequestContext();
  const action = context?.action;
  if (!action || action.committed || !resultIsSuccessful(result)) return false;

  db.actions = db.actions || {};
  db.actions[action.key] = {
    userId: action.userId,
    path: action.path,
    actionId: action.actionId,
    payloadHash: action.payloadHash,
    createdAt: Date.now()
  };
  action.committed = true;
  return true;
}

async function withDBRead(callback) {
  return dbMutex.runExclusive(async () => callback(readDB()));
}

async function withDBLock(callback) {
  return dbMutex.runExclusive(async () => {
    const db = readDB();
    const before = serializeDB(db);
    const result = await callback(db);
    commitRequestAction(db, result);
    pruneDB(db);
    const after = serializeDB(db);
    if (after !== before) writeDB(db, { serialized: after });
    return result;
  });
}

module.exports = {
  getDBPath,
  blankDB,
  ensureDBShape,
  readDB,
  writeDB,
  withDBRead,
  withDBLock,
  pruneDB
};
