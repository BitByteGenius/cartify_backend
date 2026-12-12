import crypto from "crypto";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import AuthSession from "../models/authSession.model.js";
import env, { isEmailConfigured } from "../config/env.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import { resolveEffectivePermissions } from "../constants/permissions.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { generateRandomToken, hashToken } from "../utils/generateRandomToken.js";
import { sendEmail } from "../services/email.service.js";
import { extractClientMeta, recordAuditLog } from "../services/audit.service.js";
import {
  issueAuthSession,
  revokeAllUserSessions,
  revokeSingleSession,
  rotateRefreshSession,
} from "../services/tokenSession.service.js";

const parseDeviceLabel = (userAgent = "") => {
  const ua = String(userAgent);
  if (!ua) return "Admin Client";
  if (ua.includes("Edg/")) return "Microsoft Edge";
  if (ua.includes("Chrome/")) return "Google Chrome";
  if (ua.includes("Firefox/")) return "Mozilla Firefox";
  if (ua.includes("Safari/") && !ua.includes("Chrome/")) return "Apple Safari";
  if (ua.includes("Dart/")) return "Flutter Admin App";
  return ua.slice(0, 60);
};

const issueAdminSession = async ({ user, req }) => {
  const { ipAddress, userAgent } = extractClientMeta(req);
  const deviceLabel = String(
    req.body?.deviceLabel || parseDeviceLabel(userAgent)
  ).trim();

  if (!user.adminProfile) {
    user.adminProfile = {
      adminRole: "super_admin",
      permissions: ["*"],
      assignedCityIds: [],
      twoFactorEnabled: false,
      lastLoginAt: new Date(),
    };
  } else {
    user.adminProfile.lastLoginAt = new Date();
  }
  await user.save();

  const authTokens = await issueAuthSession({ user, req, role: "admin" });
  if (deviceLabel && authTokens.session) {
    authTokens.session.deviceLabel = deviceLabel;
    await authTokens.session.save().catch(() => {});
  }

  await recordAuditLog({
    req,
    admin: user,
    action: "ADMIN_LOGIN",
    entityType: "auth_session",
    entityId: authTokens.session._id,
    updatedValue: {
      ipAddress,
      deviceLabel,
      adminRole: user.adminProfile?.adminRole || "super_admin",
    },
  });

  const safeUser = user.toSafeJSON();
  safeUser.effectivePermissions = resolveEffectivePermissions(user);

  return {
    token: authTokens.token,
    accessToken: authTokens.accessToken,
    refreshToken: authTokens.refreshToken,
    expiresIn: authTokens.expiresIn,
    user: safeUser,
    session: authTokens.session,
  };
};

// POST /api/admin/auth/login
export const adminLogin = asyncHandler(async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const { ipAddress, userAgent } = extractClientMeta(req);

  const user = await User.findOne({ email }).select(
    "+password +failedLoginAttempts +lockUntil +lastFailedLoginAt +adminProfile.twoFactorCodeHash +adminProfile.twoFactorCodeExpires"
  );

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid email or password");
  }

  if (user.role !== "admin") {
    await AuthSession.create({
      userId: user._id,
      role: user.role,
      jti: `failed-${crypto.randomUUID()}`,
      status: "failed",
      ipAddress,
      userAgent,
      deviceLabel: parseDeviceLabel(userAgent),
      failureReason: "Non-admin role attempted admin login",
    }).catch(() => {});
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Access denied. Administrator account required."
    );
  }

  if (user.isAccountLocked()) {
    throw new ApiError(
      423,
      "Administrator account temporarily locked due to repeated failed attempts. Please try again later.",
      "ACCOUNT_LOCKED"
    );
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    const attemptState = await user.registerFailedLogin();
    await AuthSession.create({
      userId: user._id,
      role: "admin",
      jti: `failed-${crypto.randomUUID()}`,
      status: "failed",
      ipAddress,
      userAgent,
      deviceLabel: parseDeviceLabel(userAgent),
      failureReason: attemptState.isLocked
        ? "Account temporarily locked after failed attempts"
        : "Invalid password",
    }).catch(() => {});
    if (attemptState.isLocked) {
      throw new ApiError(
        423,
        "Administrator account temporarily locked due to repeated failed attempts. Please try again later.",
        "ACCOUNT_LOCKED"
      );
    }
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid email or password");
  }

  if (!user.isActive || user.isBlocked) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      user.isBlocked
        ? "Your administrator account has been blocked."
        : "Your administrator account is deactivated."
    );
  }

  await user.resetFailedLogins();

  if (user.adminProfile?.twoFactorEnabled) {
    const code = String(crypto.randomInt(100000, 999999));
    user.adminProfile.twoFactorCodeHash = hashToken(code);
    user.adminProfile.twoFactorCodeExpires = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    if (isEmailConfigured()) {
      await sendEmail({
        to: user.email,
        subject: "OjiKart Admin 2FA Verification Code",
        html: `
          <h2>Two-Factor Verification</h2>
          <p>Your OjiKart Super Admin verification code is:</p>
          <p style="font-size:24px;font-weight:bold;letter-spacing:4px;">${code}</p>
          <p>This code expires in 10 minutes.</p>
        `,
      }).catch((err) => {
        console.error("Failed to send 2FA code email:", err.message);
      });
    }

    const challengeToken = jwt.sign(
      { id: user._id, purpose: "admin_2fa" },
      env.jwtSecret,
      { expiresIn: "10m" }
    );

    return sendSuccess(res, {
      statusCode: HTTP_STATUS.OK,
      message: "Two-factor authentication code sent to your admin email.",
      data: {
        requiresTwoFactor: true,
        challengeToken,
        email: user.email,
      },
    });
  }

  const {
    token,
    accessToken,
    refreshToken,
    expiresIn,
    user: safeUser,
    session,
  } = await issueAdminSession({ user, req });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin login successful",
    data: {
      requiresTwoFactor: false,
      token,
      accessToken,
      refreshToken,
      expiresIn,
      user: safeUser,
      session,
    },
  });
});

// POST /api/admin/auth/2fa/verify-login
export const verifyAdminTwoFactorLogin = asyncHandler(async (req, res) => {
  const { challengeToken, code } = req.body;

  let decoded;
  try {
    decoded = jwt.verify(String(challengeToken || ""), env.jwtSecret);
  } catch {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Two-factor challenge expired. Please sign in again."
    );
  }

  if (decoded.purpose !== "admin_2fa") {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid challenge token");
  }

  const user = await User.findById(decoded.id).select(
    "+adminProfile.twoFactorCodeHash +adminProfile.twoFactorCodeExpires"
  );
  if (!user || user.role !== "admin" || !user.isActive || user.isBlocked) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Admin account unavailable");
  }

  const expectedHash = user.adminProfile?.twoFactorCodeHash;
  const expiresAt = user.adminProfile?.twoFactorCodeExpires;
  if (
    !expectedHash ||
    !expiresAt ||
    expiresAt <= new Date() ||
    hashToken(String(code).trim()) !== expectedHash
  ) {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Invalid or expired verification code"
    );
  }

  user.adminProfile.twoFactorCodeHash = "";
  user.adminProfile.twoFactorCodeExpires = null;
  const {
    token,
    accessToken,
    refreshToken,
    expiresIn,
    user: safeUser,
    session,
  } = await issueAdminSession({ user, req });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Two-factor verification successful",
    data: {
      requiresTwoFactor: false,
      token,
      accessToken,
      refreshToken,
      expiresIn,
      user: safeUser,
      session,
    },
  });
});

// POST /api/admin/auth/refresh
export const refreshAdminSession = asyncHandler(async (req, res) => {
  const result = await rotateRefreshSession({
    refreshToken: req.body?.refreshToken,
    expectedRoles: ["admin"],
    req,
  });

  const safeUser = result.user.toSafeJSON();
  safeUser.effectivePermissions = resolveEffectivePermissions(result.user);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin session refreshed",
    data: {
      token: result.token,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
      user: safeUser,
    },
  });
});

// GET /api/admin/auth/me
export const getAdminSession = asyncHandler(async (req, res) => {
  const safeUser = req.user.toSafeJSON();
  safeUser.effectivePermissions = resolveEffectivePermissions(req.user);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin session verified",
    data: {
      user: safeUser,
      currentSessionId: req.session ? String(req.session._id) : null,
    },
  });
});

// POST /api/admin/auth/logout
export const adminLogout = asyncHandler(async (req, res) => {
  const jti = req.authTokenClaims?.jti || req.session?.jti;
  if (jti) {
    await revokeSingleSession({
      userId: req.user._id,
      jti,
      reason: "Admin logout",
    });
  }

  await recordAuditLog({
    req,
    action: "ADMIN_LOGOUT",
    entityType: "auth_session",
    entityId: req.session?._id || "",
  });

  res.clearCookie("token");
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin logout successful",
  });
});

// POST /api/admin/auth/logout-all
export const adminLogoutAll = asyncHandler(async (req, res) => {
  await revokeAllUserSessions(req.user._id, {
    reason: "Admin logged out from all sessions",
    bumpTokenVersion: true,
  });

  await recordAuditLog({
    req,
    action: "ADMIN_LOGOUT_ALL",
    entityType: "auth_session",
    entityId: req.user._id,
  });

  res.clearCookie("token");
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "All administrator sessions revoked",
  });
});

// POST /api/admin/auth/forgot-password
export const adminForgotPassword = asyncHandler(async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const user = await User.findOne({ email, role: "admin" });

  if (user) {
    const { rawToken, hashedToken } = generateRandomToken();
    user.passwordResetToken = hashedToken;
    user.passwordResetExpires = Date.now() + 10 * 60 * 1000;
    await user.save();

    if (isEmailConfigured()) {
      const resetUrl = `${env.frontendUrl}/reset-password?token=${rawToken}`;
      await sendEmail({
        to: user.email,
        subject: "Reset your OjiKart Admin password",
        html: `
          <h2>Admin Password Reset</h2>
          <p>Use the reset token below or click the link to reset your password.</p>
          <p>Reset Token: <strong>${rawToken}</strong></p>
          <a href="${resetUrl}">Reset Password</a>
          <p>This token expires in 10 minutes.</p>
        `,
      }).catch((err) => {
        console.error("Failed to send admin reset email:", err.message);
      });
    }
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "If an admin account exists, a password reset token has been sent.",
  });
});

// PATCH /api/admin/auth/reset-password/:token & POST /api/admin/auth/reset-password
export const adminResetPassword = asyncHandler(async (req, res) => {
  const token = req.params?.token || req.body?.token;
  const { password } = req.body;
  const hashedToken = hashToken(String(token || "").trim());

  const user = await User.findOne({
    role: "admin",
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  }).select("+passwordResetToken +passwordResetExpires");

  if (!user) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid or expired reset token"
    );
  }

  user.password = password;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.tokenVersion = Number(user.tokenVersion || 0) + 1;
  await user.save();

  await revokeAllUserSessions(user._id, {
    reason: "Admin password reset",
    bumpTokenVersion: false,
  });

  await recordAuditLog({
    req,
    admin: user,
    action: "ADMIN_PASSWORD_RESET",
    entityType: "user",
    entityId: user._id,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin password reset successfully",
  });
});

// PATCH /api/admin/auth/change-password
export const adminChangePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword, revokeOtherSessions = true } = req.body;

  const user = await User.findById(req.user._id).select("+password");
  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Admin account not found");
  }

  const isMatch = await user.comparePassword(String(currentPassword || ""));
  if (!isMatch) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Current password is incorrect"
    );
  }

  user.password = newPassword;
  await user.save();

  if (revokeOtherSessions) {
    await revokeAllUserSessions(user._id, {
      exceptJti: req.session?.jti || null,
      reason: "Admin changed password",
      bumpTokenVersion: !req.session?.jti,
    });
  }

  await recordAuditLog({
    req,
    action: "ADMIN_CHANGE_PASSWORD",
    entityType: "user",
    entityId: user._id,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Password updated successfully",
  });
});

// POST /api/admin/auth/2fa/toggle
export const toggleAdminTwoFactor = asyncHandler(async (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const user = await User.findById(req.user._id);
  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Admin account not found");
  }

  if (!user.adminProfile) {
    user.adminProfile = {
      adminRole: "super_admin",
      permissions: ["*"],
      assignedCityIds: [],
      twoFactorEnabled: enabled,
    };
  } else {
    user.adminProfile.twoFactorEnabled = enabled;
  }
  await user.save();

  await recordAuditLog({
    req,
    action: "ADMIN_2FA_TOGGLE",
    entityType: "user",
    entityId: user._id,
    updatedValue: { twoFactorEnabled: enabled },
  });

  const safeUser = user.toSafeJSON();
  safeUser.effectivePermissions = resolveEffectivePermissions(user);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: enabled
      ? "Two-factor authentication enabled"
      : "Two-factor authentication disabled",
    data: { user: safeUser },
  });
});

// GET /api/admin/auth/sessions
export const getAdminSessions = asyncHandler(async (req, res) => {
  const sessions = await AuthSession.find({
    userId: req.user._id,
    status: "active",
  })
    .sort({ lastSeenAt: -1 })
    .limit(25);

  const currentId = req.session ? String(req.session._id) : null;
  const formatted = sessions.map((s) => ({
    ...s.toJSON(),
    isCurrent: currentId === String(s._id),
  }));

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Active sessions fetched successfully",
    data: formatted,
  });
});

// DELETE /api/admin/auth/sessions/:sessionId
export const revokeAdminSession = asyncHandler(async (req, res) => {
  const session = await AuthSession.findOne({
    _id: req.params.sessionId,
    userId: req.user._id,
  });

  if (!session) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Session not found");
  }

  session.status = "revoked";
  session.revokedAt = new Date();
  await session.save();

  await recordAuditLog({
    req,
    action: "ADMIN_SESSION_REVOKED",
    entityType: "auth_session",
    entityId: session._id,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Session revoked successfully",
  });
});

// GET /api/admin/auth/login-history
export const getAdminLoginHistory = asyncHandler(async (req, res) => {
  const history = await AuthSession.find({ userId: req.user._id })
    .sort({ loginAt: -1 })
    .limit(50);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Login history fetched successfully",
    data: history,
  });
});
