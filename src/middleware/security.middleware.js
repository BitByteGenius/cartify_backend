import cors from "cors";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import helmet from "helmet";
import env from "../config/env.js";

const LOCAL_DEV_ORIGIN_REGEX =
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?$/i;

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const normalizeOrigin = (value) =>
  String(value || "")
    .trim()
    .replace(/\/+$/, "");

const parseAllowedOrigins = () => {
  const configured = String(env.corsOrigin || "")
    .split(",")
    .map(normalizeOrigin)
    .filter((origin) => origin && origin !== "*");

  const defaults = [env.frontendUrl, env.baseUrl]
    .map(normalizeOrigin)
    .filter(Boolean);

  return new Set([...configured, ...defaults]);
};

export const isCorsOriginAllowed = (origin) => {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const allowedSet = parseAllowedOrigins();
  if (allowedSet.has(normalized)) {
    return true;
  }

  if (!env.isProduction && LOCAL_DEV_ORIGIN_REGEX.test(normalized)) {
    return true;
  }

  return false;
};

export const helmetMiddleware = helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  referrerPolicy: { policy: "no-referrer" },
  frameguard: { action: "deny" },
  contentSecurityPolicy: env.isProduction ? undefined : false,
});

export const corsMiddleware = cors({
  origin(origin, callback) {
    if (isCorsOriginAllowed(origin)) {
      return callback(null, true);
    }
    const err = new Error("Origin not allowed by CORS policy.");
    err.statusCode = 403;
    return callback(err, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Device-Name"],
  credentials: true,
  maxAge: 600,
});

export const sanitizeValueInPlace = (value, depth = 0, seen = new WeakSet()) => {
  if (!value || typeof value !== "object" || depth > 20) {
    return value;
  }
  if (seen.has(value)) return value;
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      sanitizeValueInPlace(value[i], depth + 1, seen);
    }
    return value;
  }

  const keys = Object.keys(value);
  for (const key of keys) {
    if (
      key.startsWith("$") ||
      key.includes(".") ||
      DANGEROUS_KEYS.has(key)
    ) {
      delete value[key];
      continue;
    }
    sanitizeValueInPlace(value[key], depth + 1, seen);
  }
  return value;
};

// Express 5 exposes req.query as a read-only prototype getter, so mutate nested objects in place
export const nosqlSanitizeMiddleware = (req, _res, next) => {
  try {
    if (req.body && typeof req.body === "object") {
      sanitizeValueInPlace(req.body);
    }
    if (req.params && typeof req.params === "object") {
      sanitizeValueInPlace(req.params);
    }
    if (req.query && typeof req.query === "object") {
      sanitizeValueInPlace(req.query);
    }
  } catch {
    // Never leak internal parser errors
  }
  next();
};

export const createSecurityRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 100,
  message = "Too many requests, please try again later.",
  keyByIdentifier = false,
  skipInTest = true,
} = {}) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () =>
      skipInTest &&
      process.env.NODE_ENV === "test" &&
      process.env.ENABLE_TEST_RATE_LIMIT !== "true",
    keyGenerator: (req) => {
      const clientIp = ipKeyGenerator(req.ip || "127.0.0.1");
      if (!keyByIdentifier) return clientIp;
      const identifier = String(
        req.body?.email || req.body?.identifier || ""
      )
        .trim()
        .toLowerCase();
      return identifier ? `${clientIp}:${identifier}` : clientIp;
    },
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message,
      });
    },
  });

export const globalApiLimiter = createSecurityRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: env.isProduction ? 400 : 1200,
  message: "Too many API requests from this client. Please try again later.",
});

export const authEndpointLimiter = createSecurityRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  keyByIdentifier: true,
  message:
    "Too many authentication attempts. Please wait a few minutes and try again.",
});

export const sensitiveActionLimiter = createSecurityRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyByIdentifier: true,
  message: "Too many sensitive requests. Please try again later.",
});
