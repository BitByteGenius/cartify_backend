import express from "express";
import {
  registerUser,
  loginUser,
  refreshCustomerSession,
  customerLogout,
  customerLogoutAll,
  getCustomerSessions,
  revokeCustomerSession,
  verifyEmail,
  resendVerificationEmail,
  forgotPassword,
  resetPassword,
  verificationStatus,
} from "../controllers/auth.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authEndpointLimiter } from "../middleware/security.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";
import {
  validateRegister,
  validateLogin,
  validateRefreshToken,
  validateEmailOnly,
  validateResetPassword,
} from "../validations/auth.validation.js";

const router = express.Router();

router.post(
  "/register",
  authEndpointLimiter,
  validateRequest(validateRegister),
  registerUser
);
router.post(
  "/login",
  authEndpointLimiter,
  validateRequest(validateLogin),
  loginUser
);
router.post(
  "/refresh",
  authEndpointLimiter,
  validateRequest(validateRefreshToken),
  refreshCustomerSession
);
router.post("/logout", protect, customerLogout);
router.post("/logout-all", protect, customerLogoutAll);
router.get("/sessions", protect, getCustomerSessions);
router.delete(
  "/sessions/:sessionId",
  protect,
  validateObjectIdParam("sessionId"),
  revokeCustomerSession
);

router.get("/verify-email", verifyEmail);
router.post(
  "/resend-verification",
  authEndpointLimiter,
  validateRequest(validateEmailOnly),
  resendVerificationEmail
);
router.get("/verification-status", protect, verificationStatus);

router.post(
  "/forgot-password",
  authEndpointLimiter,
  validateRequest(validateEmailOnly),
  forgotPassword
);
router.patch(
  "/reset-password/:token",
  authEndpointLimiter,
  validateRequest(validateResetPassword),
  resetPassword
);
router.post(
  "/reset-password",
  authEndpointLimiter,
  validateRequest(validateResetPassword),
  resetPassword
);

export default router;
