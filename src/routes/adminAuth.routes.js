import express from "express";
import {
  adminChangePassword,
  adminForgotPassword,
  adminLogin,
  adminLogout,
  adminResetPassword,
  getAdminLoginHistory,
  getAdminSession,
  getAdminSessions,
  revokeAdminSession,
  toggleAdminTwoFactor,
  verifyAdminTwoFactorLogin,
} from "../controllers/adminAuth.controller.js";
import {
  authorizeAdmin,
  createRateLimiter,
  protect,
} from "../middleware/auth.middleware.js";
import {
  validateAdminChangePassword,
  validateAdminTwoFactorVerify,
  validateEmailOnly,
  validateLogin,
  validateResetPassword,
} from "../validations/auth.validation.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";

const router = express.Router();
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 40 });

router.post("/login", authLimiter, validateRequest(validateLogin), adminLogin);
router.post(
  "/2fa/verify-login",
  authLimiter,
  validateRequest(validateAdminTwoFactorVerify),
  verifyAdminTwoFactorLogin
);
router.post(
  "/forgot-password",
  authLimiter,
  validateRequest(validateEmailOnly),
  adminForgotPassword
);
router.patch(
  "/reset-password/:token",
  authLimiter,
  validateRequest(validateResetPassword),
  adminResetPassword
);
router.post(
  "/reset-password",
  authLimiter,
  validateRequest(validateResetPassword),
  adminResetPassword
);

const adminGuard = [protect, authorizeAdmin];

router.get("/me", ...adminGuard, getAdminSession);
router.post("/logout", ...adminGuard, adminLogout);
router.patch(
  "/change-password",
  ...adminGuard,
  validateRequest(validateAdminChangePassword),
  adminChangePassword
);
router.post("/2fa/toggle", ...adminGuard, toggleAdminTwoFactor);
router.get("/sessions", ...adminGuard, getAdminSessions);
router.delete(
  "/sessions/:sessionId",
  ...adminGuard,
  validateObjectIdParam("sessionId"),
  revokeAdminSession
);
router.get("/login-history", ...adminGuard, getAdminLoginHistory);

export default router;
