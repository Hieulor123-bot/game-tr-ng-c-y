const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { withDBLock } = require("../systems/db");
const petConfig = require("../config/pets");
const { ensureUserState } = require("../systems/user");
const { makeId } = require("../systems/ids");

router.post("/activate", authMiddleware, antiDupe, async (req, res) => {
  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];

    if (!user) {
      return { status: 404, body: { error: "USER_NOT_FOUND" } };
    }

    ensureUserState(user);
    const petId = String(req.body.petId || "").trim();
    const pet = (user.pets || []).find(p => p.uid === petId);

    if (!pet) {
      return { status: 404, body: { error: "PET_NOT_FOUND" } };
    }

    user.activePets = user.activePets || [];

    let changed = false;
    if (!user.activePets.includes(petId)) {
      if (user.activePets.length >= Number(petConfig.maxActivePets || 3)) {
        return { status: 400, body: { error: "MAX_3_ACTIVE_PETS" } };
      }
      user.activePets.push(petId);
      changed = true;
    }
    if (changed) {
      db.transactions.push({
        id: makeId("tx"), actionId: req.actionId, userId: user.id,
        type: "PET_ACTIVATE", detail: { petId }, createdAt: Date.now()
      });
    }

    return {
      status: 200,
      body: {
        ok: true,
        activePets: user.activePets
      }
    };
  });

  res.status(result.status).json(result.body);
});

router.post("/dev/add", authMiddleware, antiDupe, async (req, res) => {
  if (process.env.DEV_AUTH !== "true") {
    return res.status(403).json({ error: "DEV_ONLY" });
  }

  const result = await withDBLock(async db => {
    const user = db.users[req.user.id];

    if (!user) {
      return { status: 404, body: { error: "USER_NOT_FOUND" } };
    }

    ensureUserState(user);

    const base =
      petConfig.pets.find(p => p.id === req.body.petType) ||
      petConfig.pets[0];

    const pet = {
      ...base,
      uid: makeId("pet"),
      nextReadyAt: 0,
      createdAt: Date.now()
    };

    user.pets = user.pets || [];
    user.pets.push(pet);

    return {
      status: 200,
      body: {
        ok: true,
        pet
      }
    };
  });

  res.status(result.status).json(result.body);
});

module.exports = router;
