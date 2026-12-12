import crypto from "crypto";
import AuthSession from "../models/authSession.model.js";
import User from "../models/user.model.js";
import "../models/city.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { extractClientMeta } from "../services/audit.service.js";
import {
  issueAuthSession,
  revokeAllUserSessions,
  revokeSingleSession,
  rotateRefreshSession,
} from "../services/tokenSession.service.js";

// POST /api/vendor/auth/login
export const vendorLogin = asyncHandler(async (req, res) => {
  const rawIdentifier = String(
    req.body.identifier ?? req.body.email ?? req.body.phoneNumber ?? ""
  ).trim();
  const { password } = req.body;

  const isEmail = rawIdentifier.includes("@");
  const normalizedPhone = rawIdentifier.replace(/\s+/g, "");
  const digitsOnly = rawIdentifier.replace(/\D/g, "");
  const phoneCandidates = Array.from(
    new Set(
      [
        rawIdentifier,
        normalizedPhone,
        digitsOnly,
        digitsOnly.length > 10 ? digitsOnly.slice(-10) : null,
      ].filter(Boolean)
    )
  );
  const query = isEmail
    ? { email: rawIdentifier.toLowerCase() }
    : { phoneNumber: { $in: phoneCandidates } };

  const user = await User.findOne(query)
    .select("+password +failedLoginAttempts +lockUntil +lastFailedLoginAt")
    .populate("assignedCity", "name state country code isActive vendorId");

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid credentials");
  }

  if (user.role !== "vendor") {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Access denied. Vendor account required."
    );
  }

  if (user.isAccountLocked()) {
    throw new ApiError(
      423,
      "Vendor account temporarily locked due to multiple failed login attempts. Please try again later.",
      "ACCOUNT_LOCKED"
    );
  }

  const isPasswordCorrect = await user.comparePassword(password);
  if (!isPasswordCorrect) {
    const { ipAddress, userAgent } = extractClientMeta(req);
    const attemptState = await user.registerFailedLogin();
    await AuthSession.create({
      userId: user._id,
      role: "vendor",
      jti: `failed-${crypto.randomUUID()}`,
      status: "failed",
      ipAddress,
      userAgent,
      deviceLabel: "Vendor App",
      failureReason: attemptState.isLocked
        ? "Account temporarily locked after failed logins"
        : "Invalid password",
    }).catch(() => {});
    if (attemptState.isLocked) {
      throw new ApiError(
        423,
        "Vendor account temporarily locked due to multiple failed login attempts. Please try again later.",
        "ACCOUNT_LOCKED"
      );
    }
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid credentials");
  }

  if (!user.isActive || user.isBlocked) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      user.isBlocked
        ? "Your vendor account has been blocked by Super Admin."
        : "Your vendor account has been deactivated."
    );
  }

  const accountStatus = user.vendorProfile?.accountStatus || "active";
  if (accountStatus === "suspended") {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Your vendor account is suspended. Please contact Super Admin."
    );
  }
  if (accountStatus === "pending") {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Your vendor account is pending Super Admin approval."
    );
  }

  if (!user.isEmailVerified) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Please verify your email before logging in.",
      "EMAIL_NOT_VERIFIED"
    );
  }

  if (!user.assignedCity || !user.assignedCity._id) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "No city assigned to this vendor. Please contact Super Admin."
    );
  }

  if (user.assignedCity.isActive === false) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Your assigned city is currently inactive. Please contact Super Admin."
    );
  }

  if (
    user.assignedCity.vendorId &&
    String(user.assignedCity.vendorId) !== String(user._id)
  ) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "City vendor assignment mismatch. Please contact Super Admin."
    );
  }

  await user.resetFailedLogins();

  const authTokens = await issueAuthSession({ user, req, role: "vendor" });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor login successful",
    data: {
      token: authTokens.token,
      accessToken: authTokens.accessToken,
      refreshToken: authTokens.refreshToken,
      expiresIn: authTokens.expiresIn,
      user: user.toSafeJSON(),
    },
  });
});

// POST /api/vendor/auth/refresh
export const refreshVendorSession = asyncHandler(async (req, res) => {
  const result = await rotateRefreshSession({
    refreshToken: req.body?.refreshToken,
    expectedRoles: ["vendor"],
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor session refreshed",
    data: {
      token: result.token,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
      user: result.user.toSafeJSON(),
    },
  });
});

// GET /api/vendor/auth/me
export const getVendorSession = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor session verified",
    data: {
      user: req.user.toSafeJSON(),
    },
  });
});

// POST /api/vendor/auth/logout
export const vendorLogout = asyncHandler(async (req, res) => {
  const jti = req.authTokenClaims?.jti || req.session?.jti;
  if (jti) {
    await revokeSingleSession({
      userId: req.user._id,
      jti,
      reason: "Vendor logout",
    });
  }
  res.clearCookie("token");
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Logout successful",
  });
});

// POST /api/vendor/auth/logout-all
export const vendorLogoutAll = asyncHandler(async (req, res) => {
  await revokeAllUserSessions(req.user._id, {
    reason: "Vendor logged out from all devices",
    bumpTokenVersion: true,
  });
  res.clearCookie("token");
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Signed out from all devices successfully",
  });
});

// GET /api/vendor/auth/sessions
export const getVendorSessions = asyncHandler(async (req, res) => {
  const sessions = await AuthSession.find({
    userId: req.user._id,
    role: "vendor",
    status: "active",
  })
    .sort({ lastSeenAt: -1 })
    .limit(20);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Active vendor sessions fetched",
    data: {
      sessions,
      currentSessionId: req.session ? String(req.session._id) : null,
    },
  });
});

// DELETE /api/vendor/auth/sessions/:sessionId
export const revokeVendorSession = asyncHandler(async (req, res) => {
  const session = await AuthSession.findOne({
    _id: req.params.sessionId,
    userId: req.user._id,
    role: "vendor",
  });

  if (!session) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Session not found");
  }

  session.status = "revoked";
  session.revokedAt = new Date();
  session.refreshTokenHash = null;
  session.failureReason = "Revoked by vendor";
  await session.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Session revoked successfully",
  });
});
