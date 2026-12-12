import crypto from "crypto";
import AuthSession from "../models/authSession.model.js";
import User from "../models/user.model.js";
import "../models/city.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import generateToken from "../utils/generateToken.js";
import { extractClientMeta } from "../services/audit.service.js";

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
    .select("+password")
    .populate("assignedCity", "name state country code isActive vendorId");

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid credentials");
  }

  const isPasswordCorrect = await user.comparePassword(password);
  if (!isPasswordCorrect) {
    const { ipAddress, userAgent } = extractClientMeta(req);
    await AuthSession.create({
      userId: user._id,
      role: "vendor",
      jti: `failed-${crypto.randomUUID()}`,
      status: "failed",
      ipAddress,
      userAgent,
      deviceLabel: "Vendor App",
      failureReason: "Invalid password",
    }).catch(() => {});
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid credentials");
  }

  if (user.role !== "vendor") {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Access denied. Vendor account required."
    );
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

  const jti = crypto.randomUUID();
  const { ipAddress, userAgent } = extractClientMeta(req);
  await AuthSession.create({
    userId: user._id,
    role: "vendor",
    jti,
    status: "active",
    ipAddress,
    userAgent,
    deviceLabel: String(req.body?.deviceLabel || "Vendor App").trim(),
    loginAt: new Date(),
    lastSeenAt: new Date(),
  }).catch(() => {});

  const token = generateToken(user._id, { jti, role: "vendor" });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor login successful",
    data: {
      token,
      user: user.toSafeJSON(),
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
  if (req.session) {
    req.session.status = "revoked";
    req.session.revokedAt = new Date();
    await req.session.save().catch(() => {});
  }
  res.clearCookie("token");
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Logout successful",
  });
});
