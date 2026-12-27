// Express application. Startup and shutdown are handled by server.js.

import express from "express";
import { fileURLToPath } from "node:url";
import { accessSync } from "node:fs";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import multer from "multer";

import mongoose from "mongoose";
import uploadRoutes from "./routes/uploadRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import sessionRoutes from "./routes/sessionRoutes.js";
import apiKeyRoutes from "./routes/apiKeyRoutes.js";
import guestSessionRoutes from "./routes/guestSessionRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import { assignDeviceId } from "./middleware/deviceMiddleware.js";

export const app = express();

app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 0));

// ── SECURITY HEADERS ────────────────────────────────────────
app.use(helmet({
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  contentSecurityPolicy: {
    directives: {
      scriptSrc: ["'self'", "https://accounts.google.com"],
      frameSrc: ["https://accounts.google.com"],
      connectSrc: ["'self'", "https://accounts.google.com"],
      imgSrc: ["'self'", "data:", "https://*.googleusercontent.com"],
      frameAncestors: ["'none'"],
    },
  },
}));

// ── CORS — restricted to known frontend origins only ───────
// In production, set CLIENT_URL in .env to your deployed
// frontend's exact URL. Falls back to localhost for dev.
const allowedOrigins = [
  process.env.CLIENT_URL || "http://localhost:5173",
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. server-to-server,
      // curl, Postman) — only browsers send an Origin header
      // for cross-site requests, so this is safe for an API.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(Object.assign(new Error("Not allowed by CORS"), { statusCode: 403 }));
      }
    },
    credentials: true,
    // REQUIRED: browsers hide custom response headers from JS by
    // default on cross-origin requests. Without this, the frontend
    // can never read X-Guest-Requests-Remaining — it silently comes
    // back undefined, which is why the badge only ever "caught up"
    // on a full page refresh instead of updating live.
    exposedHeaders: ["X-Guest-Requests-Remaining"],
  })
);

app.use(
  express.json({
    limit: "2mb",
  })
);

app.use(cookieParser(process.env.COOKIE_SECRET));
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.get("Sec-Fetch-Site") === "cross-site" && !allowedOrigins.includes(req.get("Origin"))) {
    return res.status(403).json({ success: false, message: "Untrusted origin." });
  }
  next();
});
app.get("/health/ready", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ready });
});

// Assigns every visitor a stable, anonymous deviceId cookie —
// this is what makes guest (not-logged-in) usage possible at all.
app.use("/api", assignDeviceId);

// ── RATE LIMITING on AI generation endpoint ─────────────────
// Prevents abuse / accidental runaway loops from exhausting
// your Gemini quota. 20 requests per 5 minutes per IP is
// generous for normal use (each "session" is at most 3 clicks
// — Summary/Notes/Explain) while blocking abuse.
const aiRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 20,
  message: {
    success: false,
    message: "Too many AI requests. Please wait a few minutes and try again.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60,             // plenty for a real user, blocks scripted hammering
  standardHeaders: true,
  legacyHeaders: false,
});

// ── ROUTES ───────────────────────────────────────────────────
app.use("/api", generalApiLimiter);
app.use("/api", (req, res, next) => {
  if (["POST", "PATCH"].includes(req.method) && req.path !== "/upload") {
    if (!req.body || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, message: "Expected a JSON object." });
    }
  }
  next();
});
app.use("/api/upload", rateLimit({ windowMs: 60000, limit: 10, standardHeaders: true, legacyHeaders: false }), uploadRoutes);
app.use("/api/ai", aiRateLimiter);
app.use("/api/ai", aiRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/sessions", sessionRoutes);
app.use("/api/apikey", apiKeyRoutes);
app.use("/api/guest-session", guestSessionRoutes);
app.use("/api/notifications", notificationRoutes);

// Integrated deployment serves the PWA and API on the same origin.
if (process.env.SERVE_CLIENT === "true") {
  const dist = new URL("../client/dist/", import.meta.url);
  accessSync(fileURLToPath(new URL("index.html", dist)));
  app.use(express.static(fileURLToPath(dist)));
}

app.get("/", (req, res) => {
  res.json({
    message: "AI Document Assistant API Running",
  });
});

// ── 404 FOR UNMATCHED API ROUTES ────────────────────────────
// Without this, an unknown /api/* path falls through to Express's
// default 404, which is plain text — inconsistent with every real
// route, which always returns JSON.
app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "Route not found." });
});

// ── GLOBAL ERROR HANDLER ─────────────────────────────────────
// Catches anything that reaches here uncaught — mainly multer
// errors (oversized file, too many files, wrong file type via
// fileFilter's err.statusCode above), which previously fell
// through to Express's default HTML error page instead of JSON,
// and in dev mode exposed a stack trace to the client. This is a
// pure safety net — it never runs for any request that already
// returns its own response, which is every existing route today.
app.use((err, req, res, next) => {
  if (!err.statusCode || err.statusCode >= 500) console.error("[Unhandled Error]", err.name);

  if (err instanceof multer.MulterError) {
    const messages = {
      LIMIT_FILE_SIZE: "One or more files exceed the 25MB size limit.",
      LIMIT_FILE_COUNT: "You can upload up to 10 files at a time.",
    };
    return res.status(400).json({
      success: false,
      message: messages[err.code] || "File upload error.",
    });
  }

  const status = err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
  return res.status(status).json({
    success: false,
    message: err.type ? "Invalid request body." : status < 500 ? err.message : "Something went wrong. Please try again.",
  });
});
