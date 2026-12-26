"use strict";

const PATCHED = Symbol.for("bloom.asyncRouteGuard.patched");
const WRAPPED = Symbol.for("bloom.asyncRouteGuard.wrapped");
const ROUTER_METHODS = ["all", "use", "get", "post", "put", "patch", "delete", "options", "head"];

function wrapHandler(handler) {
  if (typeof handler !== "function" || handler[WRAPPED]) return handler;

  let wrapped;
  if (handler.length === 4) {
    wrapped = function guardedErrorHandler(err, req, res, next) {
      try {
        const result = handler.call(this, err, req, res, next);
        if (result && typeof result.then === "function") result.catch(next);
        return result;
      } catch (error) {
        return next(error);
      }
    };
  } else {
    wrapped = function guardedHandler(req, res, next) {
      try {
        const result = handler.call(this, req, res, next);
        if (result && typeof result.then === "function") result.catch(next);
        return result;
      } catch (error) {
        return next(error);
      }
    };
  }

  Object.defineProperty(wrapped, WRAPPED, { value: true });
  Object.defineProperty(wrapped, "name", {
    value: handler.name ? `guarded_${handler.name}` : "guarded_handler",
    configurable: true
  });
  return wrapped;
}

function wrapArgument(argument) {
  if (Array.isArray(argument)) return argument.map(wrapArgument);
  return wrapHandler(argument);
}

function patchRouterInstance(router) {
  if (!router || router[PATCHED]) return router;
  Object.defineProperty(router, PATCHED, { value: true });

  for (const method of ROUTER_METHODS) {
    const original = router[method];
    if (typeof original !== "function") continue;
    router[method] = function guardedRegistration(...args) {
      return original.apply(this, args.map(wrapArgument));
    };
  }
  return router;
}

function installAsyncRouteGuard(express) {
  if (!express || express[PATCHED]) return;
  const originalRouter = express.Router;
  if (typeof originalRouter !== "function") throw new Error("EXPRESS_ROUTER_NOT_FOUND");

  function guardedRouterFactory(...args) {
    return patchRouterInstance(originalRouter(...args));
  }

  Object.setPrototypeOf(guardedRouterFactory, originalRouter);
  for (const key of Reflect.ownKeys(originalRouter)) {
    if (["length", "name", "prototype", "arguments", "caller"].includes(String(key))) continue;
    try {
      const descriptor = Object.getOwnPropertyDescriptor(originalRouter, key);
      if (descriptor) Object.defineProperty(guardedRouterFactory, key, descriptor);
    } catch {}
  }

  express.Router = guardedRouterFactory;
  Object.defineProperty(express, PATCHED, { value: true });
}

module.exports = { installAsyncRouteGuard, patchRouterInstance, wrapHandler };
