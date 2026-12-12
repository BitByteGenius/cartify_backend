import crypto from "crypto";
import jwt from "jsonwebtoken";
import env from "../config/env.js";

const getAccessSecret = () => {
  const secret = process.env.JWT_SECRET || env.jwtSecret;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }
  return secret;
};

const getRefreshSecret = () => {
  if (process.env.JWT_REFRESH_SECRET) {
    return process.env.JWT_REFRESH_SECRET;
  }
  if (env.jwtRefreshSecret) {
    return env.jwtRefreshSecret;
  }
  if (process.env.NODE_ENV === "test" || env.nodeEnv === "test") {
    return crypto
      .createHmac("sha256", getAccessSecret())
      .update("cartify-test-refresh-secret")
      .digest("hex");
  }
  throw new Error("JWT_REFRESH_SECRET is not configured.");
};

export const hashToken = (rawToken) =>
  crypto.createHash("sha256").update(String(rawToken || "")).digest("hex");

export const generateAccessToken = (userId, extraClaims = {}, options = {}) => {
  const payload = {
    id: userId,
    type: "access",
    ...extraClaims,
  };
  return jwt.sign(payload, getAccessSecret(), {
    expiresIn: options.expiresIn || env.jwtAccessExpiresIn || "15m",
  });
};

export const generateRefreshToken = (
  userId,
  extraClaims = {},
  options = {}
) => {
  const payload = {
    id: userId,
    type: "refresh",
    ...extraClaims,
  };
  return jwt.sign(payload, getRefreshSecret(), {
    expiresIn: options.expiresIn || env.jwtRefreshExpiresIn || "7d",
  });
};

export const verifyAccessToken = (token) =>
  jwt.verify(token, getAccessSecret());

export const verifyRefreshToken = (token) =>
  jwt.verify(token, getRefreshSecret());

// Backward-compatible default helper used across existing modules and tests
const generateToken = (userId, extraClaims = {}, options = {}) =>
  generateAccessToken(userId, extraClaims, options);

export default generateToken;
