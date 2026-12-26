"use strict";
const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const { ensureUserState, creditEarnedCoins } = require("../systems/user");
const { makeId } = require("../systems/ids");
const tasks = require("../config/tasks");

function dateKey(timestamp = Date.now()) {
  const date = new Date(Number(timestamp));
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function stateFor(db, user) {
  const today = dateKey() || new Date().toISOString().slice(0, 10);
  user.dailyTaskClaims = user.dailyTaskClaims && typeof user.dailyTaskClaims === "object" ? user.dailyTaskClaims : {};
  user.dailyTaskClaims[today] = user.dailyTaskClaims[today] || {};
  const keepDates = Object.keys(user.dailyTaskClaims).sort().slice(-14);
  user.dailyTaskClaims = Object.fromEntries(keepDates.map(key => [key, user.dailyTaskClaims[key]]));
  user.dailyTaskClaims[today] = user.dailyTaskClaims[today] || {};
  const txs = (db.transactions || []).filter(tx => tx.userId === user.id && dateKey(tx.createdAt) === today);

  const items = tasks.map(task => {
    const now = txs.reduce((count, tx) => count + (task.types.includes(tx.type) ? 1 : 0), 0);
    return {
      id: task.id,
      text: task.text,
      need: task.need,
      now: Math.min(now, task.need),
      reward: task.reward,
      claimed: Boolean(user.dailyTaskClaims[today][task.id])
    };
  });
  return { date: today, tasks: items };
}

router.get("/", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureUserState(user);
    return { status: 200, body: { ok: true, ...stateFor(db, user), earnedCoins: user.earnedCoins } };
  });
  return res.status(result.status).json(result.body);
});

router.post("/claim", authMiddleware, antiDupe, async (req, res) => {
  const taskId = String(req.body.taskId || "").trim();
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];
    if (!user) return { status: 404, body: { error: "USER_NOT_FOUND" } };
    ensureUserState(user);
    const state = stateFor(db, user);
    const task = state.tasks.find(item => item.id === taskId);
    if (!task) return { status: 400, body: { error: "TASK_NOT_FOUND" } };
    if (task.claimed) return { status: 409, body: { error: "TASK_ALREADY_CLAIMED" } };
    if (task.now < task.need) return { status: 400, body: { error: "TASK_NOT_COMPLETED" } };

    user.dailyTaskClaims[state.date][task.id] = Date.now();
    const credit = creditEarnedCoins(user, task.reward);
    db.transactions.push({
      id: makeId("tx"),
      actionId: req.actionId,
      userId: user.id,
      type: "DAILY_TASK_REWARD",
      detail: { date: state.date, taskId: task.id, reward: task.reward, credited: credit.credited },
      createdAt: Date.now()
    });

    return {
      status: 200,
      body: { ok: true, taskId: task.id, reward: task.reward, earnedCoins: user.earnedCoins, ...stateFor(db, user) }
    };
  });
  return res.status(result.status).json(result.body);
});

module.exports = router;
