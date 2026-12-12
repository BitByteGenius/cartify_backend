import { isNonEmptyString, isValidEmail } from "./validate.js";

export const validateRegister = (req) => {
  const body = req.body || {};
  const errors = [];

  if (!isNonEmptyString(body.firstName)) {
    errors.push("First name is required");
  }
  if (!isNonEmptyString(body.lastName)) {
    errors.push("Last name is required");
  }
  if (!isNonEmptyString(body.username) || body.username.trim().length < 3) {
    errors.push("Username must be at least 3 characters");
  }
  if (!isValidEmail(body.email)) {
    errors.push("Valid email is required");
  }
  if (typeof body.password !== "string" || body.password.length < 6) {
    errors.push("Password must be at least 6 characters");
  }

  return errors;
};

export const validateLogin = (req) => {
  const body = req.body || {};
  const errors = [];

  if (!isValidEmail(body.email)) {
    errors.push("Valid email is required");
  }
  if (!isNonEmptyString(body.password)) {
    errors.push("Password is required");
  }

  return errors;
};

export const validateVendorLogin = (req) => {
  const body = req.body || {};
  const errors = [];
  const rawIdentifier = body.identifier ?? body.email ?? body.phoneNumber;

  if (!isNonEmptyString(rawIdentifier)) {
    errors.push("Email or mobile number is required");
  } else {
    const trimmed = rawIdentifier.trim();
    const looksLikeEmail = trimmed.includes("@");
    if (looksLikeEmail && !isValidEmail(trimmed)) {
      errors.push("Valid email is required");
    } else if (!looksLikeEmail) {
      const digits = trimmed.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) {
        errors.push("Valid email or mobile number is required");
      }
    }
  }

  if (!isNonEmptyString(body.password)) {
    errors.push("Password is required");
  }

  return errors;
};

export const validateEmailOnly = (req) => {
  const body = req.body || {};
  if (!isValidEmail(body.email)) {
    return ["Valid email is required"];
  }
  return [];
};

export const validateResetPassword = (req) => {
  const body = req.body || {};
  const token = req.params?.token || body.token;
  const errors = [];

  if (!isNonEmptyString(token)) {
    errors.push("Reset token is required");
  }
  if (typeof body.password !== "string" || body.password.length < 6) {
    errors.push("Password must be at least 6 characters");
  }

  return errors;
};

export const validateAdminChangePassword = (req) => {
  const body = req.body || {};
  const errors = [];

  if (!isNonEmptyString(body.currentPassword)) {
    errors.push("Current password is required");
  }
  if (typeof body.newPassword !== "string" || body.newPassword.length < 6) {
    errors.push("New password must be at least 6 characters");
  }

  return errors;
};

export const validateAdminTwoFactorVerify = (req) => {
  const body = req.body || {};
  const errors = [];

  if (!isNonEmptyString(body.challengeToken)) {
    errors.push("Challenge token is required");
  }
  if (!isNonEmptyString(body.code) || String(body.code).trim().length < 4) {
    errors.push("Valid verification code is required");
  }

  return errors;
};

export const validateRefreshToken = (req) => {
  const body = req.body || {};
  const errors = [];

  if (!isNonEmptyString(body.refreshToken)) {
    errors.push("Refresh token is required");
  }

  return errors;
};
