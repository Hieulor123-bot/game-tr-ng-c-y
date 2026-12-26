"use strict";
const crypto = require("crypto");

function makeId(prefix = "id") {
  const uuid = typeof crypto.randomUUID === "function"
    ? crypto.randomUUID().replace(/-/g, "")
    : crypto.randomBytes(16).toString("hex");
  return `${prefix}_${Date.now()}_${uuid.slice(0, 16)}`;
}

module.exports = { makeId };
