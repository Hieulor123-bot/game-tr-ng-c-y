"use strict";
const express = require("express");
const router = express.Router();

const { authMiddleware } = require("../systems/auth");
const { withDBLock } = require("../systems/db");


router.get("/packages", authMiddleware, (req, res) => {
  return res.json({ ok: true, packages: {}, enabled:false });
});

router.get("/invoices", authMiddleware, async (req, res) => {
  const result = await withDBLock(async db => ({
    ok: true,
    invoices: (db.starInvoices || [])
      .filter(invoice => invoice.userId === req.user.id)
      .slice(-20)
      .reverse()
      .map(invoice => ({
        id: invoice.id,
        packId: invoice.packId,
        stars: invoice.stars,
        gems: invoice.gems,
        status: invoice.status,
        createdAt: invoice.createdAt,
        paidAt: invoice.paidAt || 0
      }))
  }));
  return res.json(result);
});

router.post("/create-invoice", authMiddleware, (_req,res)=>res.status(403).json({error:"PAYMENTS_DISABLED"}));
module.exports=router;
