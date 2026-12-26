"use strict";

const allItems = require("./crops").shopItems();
const { SEED_ROTATION } = require("./shopRotation");

// Chỉ đưa các cây thuộc vòng quay hiện tại vào Seed Shop.
const items = Object.fromEntries(
  Object.entries(allItems).filter(([itemId]) => Boolean(SEED_ROTATION[itemId]))
);

module.exports = { items };
