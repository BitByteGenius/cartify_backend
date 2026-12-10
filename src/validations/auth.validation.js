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
