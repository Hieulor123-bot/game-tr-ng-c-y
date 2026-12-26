"use strict";

const { AsyncLocalStorage } = require("node:async_hooks");

const storage = new AsyncLocalStorage();

function requestContextMiddleware(req, res, next) {
  storage.run({ req, res, action: null }, next);
}

function getRequestContext() {
  return storage.getStore() || null;
}

module.exports = { requestContextMiddleware, getRequestContext };
