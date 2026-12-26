"use strict";
const crypto = require("node:crypto");
const { withDBRead, withDBLock } = require("./db");
const { getRequestContext } = require("./requestContext");

const ACTION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ACTIONS = 50_000;
const REPLAY_TTL_MS = 10 * 60 * 1000;
const MAX_REPLAYS = 250;
const MAX_REPLAY_BYTES = 64 * 1024;
const pendingActions = new Map();
const completedActions = new Map();

function cleanActionId(value) {
  const id = String(value || "").trim();
  if (id.length < 8 || id.length > 160) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(id)) return null;
  return id;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (key === "action_id") continue;
    out[key] = canonicalize(value[key]);
  }
  return out;
}

function getPayloadHash(body) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalize(body || {})))
    .digest("hex");
}

function pruneCompletedActions(now = Date.now()) {
  for (const [key, entry] of completedActions) {
    if (now - entry.createdAt > REPLAY_TTL_MS) completedActions.delete(key);
  }
  while (completedActions.size > MAX_REPLAYS) {
    completedActions.delete(completedActions.keys().next().value);
  }
}

function cloneReplayBody(body) {
  try {
    const serialized = JSON.stringify(body);
    if (!serialized || Buffer.byteLength(serialized, "utf8") > MAX_REPLAY_BYTES) return null;
    return JSON.parse(serialized);
  } catch {
    return null;
  }
}

async function persistSuccessfulFallback(action) {
  if (!action || action.committed) return;
  await withDBLock(async db => {
    db.actions = db.actions || {};
    if (!db.actions[action.key]) {
      db.actions[action.key] = {
        userId: action.userId,
        path: action.path,
        actionId: action.actionId,
        payloadHash: action.payloadHash,
        createdAt: Date.now()
      };
    }
    action.committed = true;
    return { status: 200 };
  });
}

async function antiDupe(req, res, next) {
  if (!req.user?.id) return res.status(401).json({ error: "UNAUTHORIZED" });
  const actionId = cleanActionId(req.body?.action_id);
  if (!actionId) return res.status(400).json({ error: "INVALID_ACTION_ID" });

  const routePath = String(req.baseUrl || "") + String(req.path || "");
  const key = `${req.user.id}:${routePath}:${actionId}`;
  const payloadHash = getPayloadHash(req.body);
  pruneCompletedActions();
  const completed = completedActions.get(key);
  if (completed) {
    if (completed.payloadHash !== payloadHash) {
      return res.status(409).json({ error: "ACTION_ID_PAYLOAD_CONFLICT" });
    }
    res.setHeader?.("X-Idempotent-Replay", "true");
    return res.status(completed.status).json(completed.body);
  }
  if (pendingActions.has(key)) {
    const samePayload = pendingActions.get(key) === payloadHash;
    return res.status(409).json({ error: samePayload ? "DUPLICATE_ACTION" : "ACTION_ID_PAYLOAD_CONFLICT" });
  }

  // Reserve before awaiting disk I/O so two simultaneous requests cannot both
  // pass the in-memory check while queued behind the database mutex.
  pendingActions.set(key, payloadHash);
  let existing;
  try {
    existing = await withDBRead(db => db.actions?.[key] || null);
  } catch (error) {
    pendingActions.delete(key);
    throw error;
  }
  if (existing) {
    pendingActions.delete(key);
    const conflict = existing.payloadHash && existing.payloadHash !== payloadHash;
    return res.status(409).json({ error: conflict ? "ACTION_ID_PAYLOAD_CONFLICT" : "DUPLICATE_ACTION" });
  }

  const action = {
    key,
    userId: req.user.id,
    path: routePath,
    actionId,
    payloadHash,
    committed: false
  };
  req.actionId = actionId;

  const context = getRequestContext();
  if (context) context.action = action;

  // Capture a small successful JSON response so a client retry after a lost
  // response receives the original result instead of needing a new mutation.
  const originalJson = res.json.bind(res);
  let replayResponse = null;
  res.json = body => {
    const status = Number(res.statusCode || 200);
    if (status >= 200 && status < 400) {
      const clonedBody = cloneReplayBody(body);
      if (clonedBody !== null) replayResponse = { status, body: clonedBody };
    }
    return originalJson(body);
  };

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    pendingActions.delete(key);
  };

  res.once("finish", () => {
    if (replayResponse && res.statusCode >= 200 && res.statusCode < 400) {
      completedActions.set(key, {
        ...replayResponse,
        payloadHash,
        createdAt: Date.now()
      });
      pruneCompletedActions();
    }
    if (res.statusCode >= 200 && res.statusCode < 400 && !action.committed) {
      Promise.resolve(persistSuccessfulFallback(action)).catch(err => {
        console.error("ACTION_COMMIT_FALLBACK_FAILED:", err);
      }).finally(release);
    } else {
      release();
    }
  });
  res.once("close", () => {
    if (!res.writableEnded) release();
  });
  return next();
}

async function cleanupActions() {
  pruneCompletedActions();
  await withDBLock(async db => {
    const now = Date.now();
    db.actions = db.actions || {};
    for (const [id, action] of Object.entries(db.actions)) {
      if (now - Number(action.createdAt || 0) > ACTION_TTL_MS) delete db.actions[id];
    }
    const entries = Object.entries(db.actions);
    if (entries.length > MAX_ACTIONS) {
      entries
        .sort((a, b) => Number(a[1]?.createdAt || 0) - Number(b[1]?.createdAt || 0))
        .slice(0, entries.length - MAX_ACTIONS)
        .forEach(([id]) => { delete db.actions[id]; });
    }
    return { status: 200 };
  });
}

function calculateRisk(user) {
  let score = 0;
  if (!user) return 100;
  if (Number(user.earnedCoins || 0) > 5_000_000_000_000) score += 30;
  if ((user.activePets || []).length > 3) score += 40;
  if (Number(user.rewardVND || 0) > 5_000_000) score += 20;
  if (Number(user.failedAdVerify || 0) >= 3) score += 25;
  return Math.min(score, 100);
}

module.exports = { antiDupe, cleanupActions, calculateRisk, cleanActionId, getPayloadHash };
