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
import generateToken from "../utils/generateToken.js";
import { generateRandomToken, hashToken } from "../utils/generateRandomToken.js";
import { sendEmail } from "../services/email.service.js";
import { extractClientMeta, recordAuditLog } from "../services/audit.service.js";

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
  const jti = crypto.randomUUID();
  const { ipAddress, userAgent } = extractClientMeta(req);
  const deviceLabel = String(
    req.body?.deviceLabel || parseDeviceLabel(userAgent)
  ).trim();

  const session = await AuthSession.create({
    userId: user._id,
    role: "admin",
    jti,
    status: "active",
    ipAddress,
    userAgent,
    deviceLabel,
    loginAt: new Date(),
    lastSeenAt: new Date(),
  });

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

  const token = generateToken(user._id, {
    jti,
    role: "admin",
    adminRole: user.adminProfile?.adminRole || "super_admin",
  });

  await recordAuditLog({
    req,
    admin: user,
    action: "ADMIN_LOGIN",
    entityType: "auth_session",
    entityId: session._id,
    updatedValue: {
      ipAddress,
      deviceLabel,
      adminRole: user.adminProfile?.adminRole || "super_admin",
    },
  });

  const safeUser = user.toSafeJSON();
  safeUser.effectivePermissions = resolveEffectivePermissions(user);

  return { token, user: safeUser, session };
};

// POST /api/admin/auth/login
export const adminLogin = asyncHandler(async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const { ipAddress, userAgent } = extractClientMeta(req);

  const user = await User.findOne({ email }).select(
    "+password +adminProfile.twoFactorCodeHash +adminProfile.twoFactorCodeExpires"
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

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    await AuthSession.create({
      userId: user._id,
      role: "admin",
      jti: `failed-${crypto.randomUUID()}`,
      status: "failed",
      ipAddress,
      userAgent,
      deviceLabel: parseDeviceLabel(userAgent),
      failureReason: "Invalid password",
    }).catch(() => {});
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

  const { token, user: safeUser, session } = await issueAdminSession({ user, req });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin login successful",
    data: {
      requiresTwoFactor: false,
      token,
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
  const { token, user: safeUser, session } = await issueAdminSession({ user, req });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Two-factor verification successful",
    data: {
      requiresTwoFactor: false,
      token,
      user: safeUser,
      session,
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
  if (req.session) {
    req.session.status = "revoked";
    req.session.revokedAt = new Date();
    await req.session.save();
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
  await user.save();

  await AuthSession.updateMany(
    { userId: user._id, status: "active" },
    { $set: { status: "revoked", revokedAt: new Date() } }
  );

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

  if (revokeOtherSessions && req.session) {
    await AuthSession.updateMany(
      { userId: user._id, status: "active", _id: { $ne: req.session._id } },
      { $set: { status: "revoked", revokedAt: new Date() } }
    );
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
