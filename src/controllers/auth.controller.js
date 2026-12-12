import User from "../models/user.model.js";
import env from "../config/env.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import generateToken from "../utils/generateToken.js";
import {
  generateRandomToken,
  hashToken,
} from "../utils/generateRandomToken.js";
import { sendEmail } from "../services/email.service.js";

const buildVerificationLink = (rawToken) =>
  `${env.baseUrl}/api/auth/verify-email?token=${rawToken}`;

const sendVerificationEmailToUser = async (user, rawToken) => {
  const verificationUrl = buildVerificationLink(rawToken);
  await sendEmail({
    to: user.email,
    subject: "Verify your Cartify account",
    html: `
      <h2>Welcome to Cartify</h2>
      <p>Hello ${user.firstName},</p>
      <p>Please verify your email address by clicking the link below.</p>
      <a href="${verificationUrl}">Verify Email</a>
      <p>This link expires in 10 minutes.</p>
    `,
  });
};

// POST /api/auth/register
export const registerUser = asyncHandler(async (req, res) => {
  const { firstName, lastName, username, email, password, phoneNumber } =
    req.body;

  const existingUser = await User.findOne({
    $or: [
      { email: email.toLowerCase().trim() },
      { username: username.toLowerCase().trim() },
    ],
  });

  if (existingUser) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Email or username already exists"
    );
  }

  const { rawToken, hashedToken } = generateRandomToken();

  const user = await User.create({
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    username: username.trim(),
    email: email.trim(),
    password,
    phoneNumber: phoneNumber ? String(phoneNumber).trim() : "",
    emailVerificationToken: hashedToken,
    emailVerificationExpires: Date.now() + 10 * 60 * 1000,
  });

  let emailSent = true;
  try {
    await sendVerificationEmailToUser(user, rawToken);
  } catch (err) {
    emailSent = false;
    console.warn("Verification email delivery failed:", err.message);
  }

  const token = generateToken(user._id);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: emailSent
      ? "Registration successful. Verification email sent."
      : "Registration successful, but verification email could not be sent right now.",
    data: {
      token,
      emailSent,
      user: user.toSafeJSON(),
    },
  });
});

// POST /api/auth/login
export const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({
    email: email.toLowerCase().trim(),
  }).select("+password");

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid email or password");
  }

  if (!user.isActive) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Your account has been deactivated"
    );
  }

  if (!user.isEmailVerified) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Please verify your email before logging in.",
      "EMAIL_NOT_VERIFIED"
    );
  }

  const isPasswordCorrect = await user.comparePassword(password);
  if (!isPasswordCorrect) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid email or password");
  }

  const token = generateToken(user._id);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Login successful",
    data: {
      token,
      user: user.toSafeJSON(),
    },
  });
});

// GET /api/auth/verify-email?token=...
export const verifyEmail = asyncHandler(async (req, res) => {
  const token = req.query?.token;

  if (!token || typeof token !== "string") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Verification token is required"
    );
  }

  const hashedToken = hashToken(token);

  const user = await User.findOne({
    emailVerificationToken: hashedToken,
    emailVerificationExpires: { $gt: Date.now() },
  }).select("+emailVerificationToken +emailVerificationExpires");

  if (!user) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Invalid or expired verification token"
    );
  }

  user.isEmailVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpires = undefined;
  await user.save();

  if (req.accepts("html") && !req.accepts("json")) {
    return res
      .status(HTTP_STATUS.OK)
      .send("<h2>Email verified successfully. You can now log in to Cartify.</h2>");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Email verified successfully",
  });
});

// POST /api/auth/resend-verification
export const resendVerificationEmail = asyncHandler(async (req, res) => {
  const { email } = req.body;

  const user = await User.findOne({
    email: email.toLowerCase().trim(),
  });

  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "User not found");
  }

  if (user.isEmailVerified) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Email is already verified");
  }

  const { rawToken, hashedToken } = generateRandomToken();
  user.emailVerificationToken = hashedToken;
  user.emailVerificationExpires = Date.now() + 10 * 60 * 1000;
  await user.save();

  await sendVerificationEmailToUser(user, rawToken);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Verification email sent",
  });
});

// GET /api/auth/verification-status
export const verificationStatus = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Verification status fetched",
    verified: Boolean(req.user.isEmailVerified),
  });
});

// POST /api/auth/forgot-password
export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  const user = await User.findOne({
    email: email.toLowerCase().trim(),
  });

  if (user) {
    const { rawToken, hashedToken } = generateRandomToken();
    user.passwordResetToken = hashedToken;
    user.passwordResetExpires = Date.now() + 10 * 60 * 1000;
    await user.save();

    const resetUrl = `${env.frontendUrl}/reset-password?token=${rawToken}`;

    await sendEmail({
      to: user.email,
      subject: "Reset your Cartify password",
      html: `
        <h2>Password Reset</h2>
        <p>Click below to reset your password or use the reset token in the Cartify app.</p>
        <p>Reset Token: <strong>${rawToken}</strong></p>
        <a href="${resetUrl}">Reset Password</a>
        <p>This link and token expire in 10 minutes.</p>
      `,
    });
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "If an account exists, a reset email has been sent",
  });
});

// PATCH /api/auth/reset-password/:token  (and POST /api/auth/reset-password)
export const resetPassword = asyncHandler(async (req, res) => {
  const token = req.params?.token || req.body?.token;
  const { password } = req.body;

  const hashedToken = hashToken(token);

  const user = await User.findOne({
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

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Password reset successfully",
  });
});
