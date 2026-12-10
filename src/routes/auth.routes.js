import express from "express";
import {
  registerUser,
  loginUser,
  verifyEmail,
  resendVerificationEmail,
  forgotPassword,
  resetPassword,
  verificationStatus,
} from "../controllers/auth.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { validateRequest } from "../validations/validate.js";
import {
  validateRegister,
  validateLogin,
  validateEmailOnly,
  validateResetPassword,
} from "../validations/auth.validation.js";

const router = express.Router();

router.post("/register", validateRequest(validateRegister), registerUser);
router.post("/login", validateRequest(validateLogin), loginUser);

router.get("/verify-email", verifyEmail);
router.post(
  "/resend-verification",
  validateRequest(validateEmailOnly),
  resendVerificationEmail
);
router.get("/verification-status", protect, verificationStatus);

router.post(
  "/forgot-password",
  validateRequest(validateEmailOnly),
  forgotPassword
);
router.patch(
  "/reset-password/:token",
  validateRequest(validateResetPassword),
  resetPassword
);
router.post(
  "/reset-password",
  validateRequest(validateResetPassword),
  resetPassword
);

export default router;
