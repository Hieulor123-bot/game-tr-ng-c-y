"use strict";
// Explicit process/test environment variables must win over the local .env.
if(process.env.LOCAL_FARM!=="1" && process.env.NODE_ENV!=="test")require("dotenv").config();

const express = require("express");
const { installAsyncRouteGuard } = require("./systems/asyncRouteGuard");
installAsyncRouteGuard(express);
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cron = require("node-cron");
const path = require("path");

const { updateRate } = require("./systems/rate");
const { cleanupActions } = require("./systems/antiDupe");
const { initTelegramNotify, stopTelegramNotify, getTelegramStatus } = require("./systems/telegramNotify");
const { attachStarsHandlers } = require("./systems/starsSystem");
const { jwtSecret } = require("./systems/auth");
const { requestContextMiddleware } = require("./systems/requestContext");
const { parseAdminIds } = require("./systems/adminCommands");

const authRoutes = require("./routes/authRoutes");
const gameRoutes = require("./routes/gameRoutes");
const farmRoutes = require("./routes/farmRoutes");
const walletRoutes = require("./routes/walletRoutes");
const vipRoutes = require("./routes/vipRoutes");
const acodeRoutes = require("./routes/acodeRoutes");
const petRoutes = require("./routes/petRoutes");
const adRoutes = require("./routes/adRoutes");
const starsRoutes = require("./routes/starsRoutes");
const adminRoutes = require("./routes/adminRoutes");
const gearsRoutes = require("./routes/gearsRoutes");
const shopRoutes = require("./routes/shopRoutes");
const boostRoutes = require("./routes/boostRoutes");
const weightRoutes = require("./routes/weightRoutes");
const otpRoutes = require("./routes/otpRoutes");
const tasksRoutes = require("./routes/tasksRoutes");
const sellRoutes = require("./routes/sellRoutes");
const GAME_VERSION = "8.3.0-alpha.1";

function normalizeOrigin(value) {
  try { return new URL(String(value || "")).origin; } catch { return ""; }
}

function allowedOrigins() {
  return String(process.env.CORS_ORIGINS || process.env.PUBLIC_GAME_URL || "")
    .split(",")
    .map(value => normalizeOrigin(value.trim()))
    .filter(Boolean);
}

function parseTrustProxy(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw || raw === "false" || raw === "0") return false;
  if (raw === "true" || raw === "1") return 1;
  if (/^\d+$/.test(raw)) return Math.max(1, Number(raw));
  if (["loopback", "linklocal", "uniquelocal"].includes(raw)) return raw;
  return false;
}

function requestHosts(req) {
  // Host is set by the browser/proxy and cannot be widened by a client supplied
  // X-Forwarded-Host header. Deployments that rewrite Host must configure
  // PUBLIC_GAME_URL/CORS_ORIGINS explicitly.
  const host = String(req.get("host") || "").trim().toLowerCase();
  return new Set(host ? [host] : []);
}

function isSameHostOrigin(origin, req) {
  try {
    const parsed = new URL(origin);
    return requestHosts(req).has(parsed.host.toLowerCase());
  } catch {
    return false;
  }
}

function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if(process.env.LOCAL_FARM==="1"){
    app.use((req,res,next)=>["127.0.0.1","localhost"].includes(req.hostname)?next():res.sendStatus(403));
  }
  app.set("trust proxy", parseTrustProxy(process.env.TRUST_PROXY));

  app.use(helmet({
    crossOriginEmbedderPolicy: false,
    frameguard: false,
    contentSecurityPolicy: {
      directives: {
        ...(process.env.LOCAL_FARM==="1"?{upgradeInsecureRequests:null}:{}),
        defaultSrc: ["'self'"],
        workerSrc: ["'self'", 'blob:'],
        scriptSrc: ["'wasm-unsafe-eval'", "'self'", "'unsafe-inline'", "https://telegram.org"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'", "https://api.telegram.org"],
        fontSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'", "https://web.telegram.org", "https://*.telegram.org"]
      }
    }
  }));

  const origins = allowedOrigins();
  app.use((req, res, next) => {
    res.vary("Origin");
    return cors({
      credentials: false,
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalized = normalizeOrigin(origin);
        if (normalized && (origins.includes(normalized) || isSameHostOrigin(normalized, req))) {
          return callback(null, true);
        }
        return callback(new Error("CORS_NOT_ALLOWED"));
      }
    })(req, res, next);
  });

  app.use(express.json({ limit: "256kb" }));
  app.use(requestContextMiddleware);
  app.use(express.urlencoded({ extended: false, limit: "64kb" }));

  const apiLimiter = rateLimit({
    windowMs: 60_000,
    max: Number(process.env.API_RATE_LIMIT_PER_MINUTE || 180),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "RATE_LIMIT" }
  });
  app.use("/api", apiLimiter);
  app.use("/api",(_req,res,next)=>{res.once("finish",()=>{if(res.statusCode>=500)require("./systems/metrics").record()});next()});

  app.get("/api/health", (req, res) => {
    res.json({ ok: true, game: "Bloom Garden", version: GAME_VERSION, build: `V${GAME_VERSION}`, time: Date.now(), telegram: getTelegramStatus() });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/game", gameRoutes);
  app.use("/api/orchard", require("./routes/orchard"));
  if (process.env.LOCAL_FARM === "1" && process.env.DEV_AUTH === "true" && process.env.NODE_ENV !== "production") {
    const html = require("fs").readFileSync(path.join(__dirname,"../client/index.html"),"utf8")
      .replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>', '<meta name="local-farm" content="1">')
      .replace(/<script src="\/src\/tgLogin[^>]+><\/script>/,"");
    app.get(["/","/index.html"],(req,res)=>res.type("html").send(html));
  }
  app.use("/api/farm", farmRoutes);
  app.use("/api/wallet", walletRoutes);
  app.use("/api/vip", vipRoutes);
  app.use("/api/acode", acodeRoutes);
  app.use("/api/pet", petRoutes);
  app.use("/api/ads", adRoutes);
  app.use("/api/stars", starsRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/gears", gearsRoutes);
  app.use("/api/shop", shopRoutes);
  app.use("/api/boost", boostRoutes);
  app.use("/api/weight", weightRoutes);
  app.use("/api/otp", otpRoutes);
  app.use("/api/tasks", tasksRoutes);
  app.use("/api/sell", sellRoutes);
  app.use("/api", gameRoutes); // tương thích endpoint /api/me cũ


  // Telegram WebView can retain old JS/CSS after a patch. Force revalidation for
  // executable UI files so the installed build is visible immediately.
  app.use((req, res, next) => {
    const requestPath = String(req.path || "").toLowerCase();
    if (
      requestPath === "/" ||
      requestPath.endsWith(".html") ||
      requestPath.endsWith(".js") ||
      requestPath.endsWith(".css") ||
      requestPath.endsWith(".webmanifest")
    ) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.setHeader("Surrogate-Control", "no-store");
      res.setHeader("X-Bloom-Build", `V${GAME_VERSION}`);
    }
    next();
  });

  const clientDir = path.join(__dirname, "../client");
  app.use("/assets", express.static(path.join(clientDir, "public/assets"), { maxAge: "1h", fallthrough: true }));
  app.use("/admin", express.static(path.join(__dirname, "../admin"), { index: "index.html", maxAge: 0 }));
  app.use("/", express.static(clientDir, { index: "index.html", maxAge: 0 }));

  app.use("/api", (req, res) => res.status(404).json({ error: "API_NOT_FOUND" }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (String(err.message) === "CORS_NOT_ALLOWED") return res.status(403).json({ error: "CORS_NOT_ALLOWED" });
    console.error("UNHANDLED_REQUEST_ERROR:", err);
    return res.status(500).json({ error: "INTERNAL_SERVER_ERROR" });
  });

  return app;
}

function validateEnvironment() {
  if (process.env.DEV_AUTH === "true" && (process.env.NODE_ENV === "production" || !["localhost","127.0.0.1","::1"].includes(process.env.HOST))) throw Error("DEV_AUTH_REQUIRES_LOCAL_HOST");
  jwtSecret();
  if (process.env.DEV_AUTH !== "true" && !String(process.env.BOT_TOKEN || "").trim()) {
    throw new Error("BOT_TOKEN_REQUIRED_WHEN_DEV_AUTH_IS_FALSE");
  }
  if (String(process.env.ADMIN_KEY || "").trim().length < 16) {
    console.warn("⚠️ ADMIN_KEY chưa đặt hoặc quá ngắn: admin API sẽ bị vô hiệu hóa.");
  }
  if (!parseAdminIds().length) {
    console.warn("⚠️ ADMIN_UIDS chưa đặt: lệnh admin Telegram sẽ bị khóa.");
  }
  if (process.env.DEV_AUTH !== "true" && !allowedOrigins().length) {
    console.warn("⚠️ Nên đặt PUBLIC_GAME_URL hoặc CORS_ORIGINS khi chạy production.");
  }
}

function parsePort(value) {
  const port = Number(value || 9261);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`INVALID_PORT:${String(value || "")}`);
  }
  return port;
}

function parseHost(value) {
  const host = String(value || "").trim();
  if (!host) return "";
  if (!/^[a-zA-Z0-9:.[\]-]+$/.test(host)) {
    throw new Error(`INVALID_HOST:${host}`);
  }
  return host;
}

function startServer() {
  validateEnvironment();
  const app = createApp();
  const port = parsePort(process.env.PORT);
  const host = parseHost(process.env.HOST);
  const runtime = { started: false, cronTasks: [] };

  // IMPORTANT: do not start Telegram polling, cron jobs, or rate refresh until
  // the HTTP server owns the port. This prevents a second BloomGarden process
  // from briefly fighting the live bot when the port is already in use.
  const server = host ? app.listen(port, host) : app.listen(port);

  server.once("listening", () => {
    if (runtime.started) return;
    runtime.started = true;
    const displayHost = host || "localhost";
    console.log(`Bloom Garden V${GAME_VERSION} running at http://${displayHost}:${port}`);
    console.log(`Admin: http://${displayHost}:${port}/admin`);

    try {
      runtime.cronTasks.push(
        cron.schedule("0 */6 * * *", () => Promise.resolve(updateRate()).catch(console.error)),
        cron.schedule("0 * * * *", () => cleanupActions().catch(console.error))
      );
      Promise.resolve(updateRate()).catch(console.error);
    } catch (error) {
      console.error("BACKGROUND_JOBS_START_FAILED:", error);
    }

    if (process.env.DISABLE_TELEGRAM_BOT !== "true") {
      try {
        const bot = initTelegramNotify();
        if (bot) attachStarsHandlers(bot);
      } catch (error) {
        console.error("TELEGRAM_START_FAILED:", error);
      }
    }
  });

  server.once("close", () => {
    for (const task of runtime.cronTasks.splice(0)) {
      try { task.stop?.(); } catch {}
      try { task.destroy?.(); } catch {}
    }
    runtime.started = false;
    Promise.resolve(stopTelegramNotify()).catch(() => {});
  });

  return server;
}

if (require.main === module) {
  const server = startServer();
  let stopping = false;

  server.once("error", error => {
    const code = String(error?.code || "");
    if (code === "EADDRINUSE") {
      console.error(`SERVER_LISTEN_FAILED: port ${process.env.PORT || 9261} is already in use. BloomGarden side services were NOT started.`);
    } else {
      console.error("SERVER_LISTEN_FAILED:", error);
    }
    process.exitCode = 1;
  });

  const shutdown = signal => {
    if (stopping) return;
    stopping = true;
    console.log(`Bloom Garden shutting down (${signal})...`);
    Promise.resolve(stopTelegramNotify())
      .catch(() => {})
      .finally(() => {
        if (!server.listening) return process.exit(process.exitCode || 0);
        server.close(() => process.exit(process.exitCode || 0));
      });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}
module.exports = { GAME_VERSION, createApp, startServer, validateEnvironment, parsePort, parseHost };
