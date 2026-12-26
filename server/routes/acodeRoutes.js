"use strict";
const express = require("express");
const router = express.Router();
const { authMiddleware } = require("../systems/auth");
const { antiDupe } = require("../systems/antiDupe");
const { redeemAcode } = require("../systems/acode");

router.post("/redeem", authMiddleware, antiDupe, async (req, res) => {
  const result = await redeemAcode(req.user.id, req.body.code, req.actionId);
  return res.status(result.status).json(result.body);
});

module.exports = router;
