import crypto from "crypto";
import AuthSession from "../models/authSession.model.js";
import User from "../models/user.model.js";
import env from "../config/env.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  verifyRefreshToken,
} from "../utils/generateToken.js";

const UNIT_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

export const parseDurationToMs = (value, fallbackMs) => {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value * 1000;
  }
  const str = String(value || "").trim().toLowerCase();
  const match = str.match(/^(\d+)([smhd])$/);
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unit = UNIT_MS[match[2]];
  if (!Number.isFinite(amount) || !unit) return fallbackMs;
  return amount * unit;
};

export const getAccessExpiresInSeconds = () =>
  Math.floor(
    parseDurationToMs(env.jwtAccessExpiresIn, 15 * 60 * 1000) / 1000
  );

export const getRefreshExpiresAt = () =>
  new Date(
    Date.now() + parseDurationToMs(env.jwtRefreshExpiresIn, 7 * 24 * 3600 * 1000)
  );

export const extractSessionMetadata = (req) => {
  const forwarded = req?.headers?.["x-forwarded-for"];
  const ipAddress =
    typeof forwarded === "string" && forwarded.trim()
      ? forwarded.split(",")[0].trim().slice(0, 64)
      : String(req?.ip || req?.socket?.remoteAddress || "").slice(0, 64);

  const userAgent = String(req?.headers?.["user-agent"] || "")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 300);

  const explicitDevice = String(req?.headers?.["x-device-name"] || "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 120);

  let deviceLabel = explicitDevice;
  if (!deviceLabel) {
    if (userAgent.includes("Chrome")) deviceLabel = "Chrome Browser";
    else if (userAgent.includes("Safari") && !userAgent.includes("Chrome"))
      deviceLabel = "Safari Browser";
    else if (userAgent.includes("Android")) deviceLabel = "Android App";
    else if (userAgent.includes("Dart") || userAgent.includes("Flutter"))
      deviceLabel = "Flutter Client";
    else if (userAgent) deviceLabel = userAgent.slice(0, 80);
    else deviceLabel = "Client Session";
  }

  return { ipAddress, userAgent, deviceLabel };
};

const buildAccessClaims = ({ user, role, jti }) => {
  const claims = {
    role,
    jti,
    tv: Number(user.tokenVersion || 0),
  };

  if (role === "vendor" && user.assignedCity) {
    claims.cityId = String(user.assignedCity._id || user.assignedCity);
  }

  if (role === "admin") {
    claims.adminRole = user.adminProfile?.adminRole || "super_admin";
  }

  return claims;
};

export const issueAuthSession = async ({
  user,
  req,
  role = user.role,
}) => {
  const jti = crypto.randomUUID();
  const tokenFamily = crypto.randomUUID();
  const tokenVersion = Number(user.tokenVersion || 0);

  const accessToken = generateAccessToken(
    user._id,
    buildAccessClaims({ user, role, jti })
  );
  const refreshToken = generateRefreshToken(user._id, {
    role,
    jti,
    tv: tokenVersion,
    family: tokenFamily,
  });

  const refreshExpiresAt = getRefreshExpiresAt();
  const meta = extractSessionMetadata(req);

  const session = await AuthSession.create({
    userId: user._id,
    role,
    jti,
    tokenFamily,
    status: "active",
    refreshTokenHash: hashToken(refreshToken),
    previousRefreshTokenHash: null,
    refreshExpiresAt,
    rotationCount: 0,
    ...meta,
    loginAt: new Date(),
    lastSeenAt: new Date(),
  });

  return {
    token: accessToken,
    accessToken,
    refreshToken,
    expiresIn: getAccessExpiresInSeconds(),
    refreshExpiresAt,
    jti,
    session,
  };
};

export const revokeSingleSession = async ({
  userId,
  jti,
  reason = "Logged out",
}) => {
  if (!userId || !jti) return null;
  return AuthSession.findOneAndUpdate(
    { userId, jti, status: "active" },
    {
      $set: {
        status: "revoked",
        revokedAt: new Date(),
        refreshTokenHash: null,
        failureReason: reason,
      },
    },
    { new: true }
  );
};

export const revokeAllUserSessions = async (
  userId,
  { exceptJti = null, reason = "Session revoked", bumpTokenVersion = true } = {}
) => {
  if (!userId) return;
  const sessionFilter = { userId, status: "active" };
  if (exceptJti) {
    sessionFilter.jti = { $ne: exceptJti };
  }

  await AuthSession.updateMany(sessionFilter, {
    $set: {
      status: "revoked",
      revokedAt: new Date(),
      refreshTokenHash: null,
      failureReason: reason,
    },
  });

  if (bumpTokenVersion && !exceptJti) {
    await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
  }
};

export const rotateRefreshSession = async ({
  refreshToken,
  expectedRoles = [],
  req,
}) => {
  if (!refreshToken || typeof refreshToken !== "string") {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Refresh token is required.");
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken.trim());
  } catch (error) {
    if (error?.name === "TokenExpiredError") {
      throw new ApiError(
        HTTP_STATUS.UNAUTHORIZED,
        "Refresh token expired. Please sign in again."
      );
    }
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid refresh token.");
  }

  if (decoded?.type !== "refresh" || !decoded?.id || !decoded?.jti) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid refresh token.");
  }

  const user = await User.findById(decoded.id).populate(
    "assignedCity",
    "name state country code isActive"
  );

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "User not found.");
  }

  if (
    expectedRoles.length > 0 &&
    !expectedRoles.includes(user.role)
  ) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Role mismatch for token refresh."
    );
  }

  if (decoded.role && decoded.role !== user.role) {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Session role mismatch. Please sign in again."
    );
  }

  if (user.isBlocked || !user.isActive) {
    await revokeAllUserSessions(user._id, {
      reason: "Account suspended or deactivated",
    });
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Account is inactive or blocked."
    );
  }

  if (
    user.role === "vendor" &&
    (!user.assignedCity || !user.assignedCity.isActive)
  ) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Assigned city is missing or inactive."
    );
  }

  if (Number(decoded.tv || 0) !== Number(user.tokenVersion || 0)) {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Session has been invalidated. Please sign in again."
    );
  }

  const incomingHash = hashToken(refreshToken.trim());

  let session = await AuthSession.findOne({
    jti: decoded.jti,
    userId: user._id,
  }).select("+refreshTokenHash +previousRefreshTokenHash");

  if (!session && decoded.family) {
    session = await AuthSession.findOne({
      userId: user._id,
      tokenFamily: decoded.family,
    }).select("+refreshTokenHash +previousRefreshTokenHash");
  }

  if (!session || session.status !== "active") {
    // Detect refresh-token reuse on revoked/previously rotated families
    const compromisedFamily =
      session?.tokenFamily || decoded.family || null;
    if (compromisedFamily) {
      await revokeAllUserSessions(user._id, {
        reason: "Refresh token reuse detected",
      });
    } else if (
      session &&
      (session.previousRefreshTokenHash === incomingHash ||
        session.refreshTokenHash === incomingHash)
    ) {
      await revokeAllUserSessions(user._id, {
        reason: "Refresh token reuse detected",
      });
    }
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Refresh token revoked or invalid. Please sign in again."
    );
  }

  if (
    session.jti !== decoded.jti ||
    session.refreshTokenHash !== incomingHash
  ) {
    // Token mismatch / reuse -> revoke all active user sessions immediately
    await revokeAllUserSessions(user._id, {
      reason: "Refresh token reuse detected",
    });
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Security alert: refresh token reuse detected. Please sign in again."
    );
  }

  if (
    session.refreshExpiresAt &&
    new Date(session.refreshExpiresAt).getTime() <= Date.now()
  ) {
    await revokeSingleSession({
      userId: user._id,
      jti: session.jti,
      reason: "Refresh token expired",
    });
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Refresh token expired. Please sign in again."
    );
  }

  const newJti = crypto.randomUUID();
  const tokenVersion = Number(user.tokenVersion || 0);
  const tokenFamily = session.tokenFamily || decoded.family || crypto.randomUUID();

  const newAccessToken = generateAccessToken(
    user._id,
    buildAccessClaims({ user, role: user.role, jti: newJti })
  );
  const newRefreshToken = generateRefreshToken(user._id, {
    role: user.role,
    jti: newJti,
    tv: tokenVersion,
    family: tokenFamily,
  });

  const refreshExpiresAt = getRefreshExpiresAt();
  const meta = extractSessionMetadata(req);

  session.previousRefreshTokenHash = incomingHash;
  session.refreshTokenHash = hashToken(newRefreshToken);
  session.jti = newJti;
  session.tokenFamily = tokenFamily;
  session.refreshExpiresAt = refreshExpiresAt;
  session.rotationCount = Number(session.rotationCount || 0) + 1;
  session.lastSeenAt = new Date();
  if (meta.ipAddress) session.ipAddress = meta.ipAddress;
  if (meta.userAgent) session.userAgent = meta.userAgent;

  await session.save();

  return {
    user,
    token: newAccessToken,
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    expiresIn: getAccessExpiresInSeconds(),
    refreshExpiresAt,
    jti: newJti,
    session,
  };
};
