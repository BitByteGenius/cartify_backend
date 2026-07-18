import express from "express";

// ======================================================
// AUTH CONTROLLER
// ======================================================
import {
  registerUser,
  loginUser,
  getProfile,
  verifyEmail,
  resendVerificationEmail,
  forgotPassword,
  resetPassword,
  verificationStatus,
} from "../controllers/auth.controller.js";

// ======================================================
// AUTHENTICATION MIDDLEWARE
// Protects routes that require a valid JWT token.
// ======================================================
import { protect } from "../middleware/auth.middleware.js";

// ======================================================
// ROUTER
// ======================================================
const router = express.Router();


// ======================================================
// AUTHENTICATION ROUTES
// ======================================================

// Register a new user
// POST /api/auth/register
router.post(
  "/register",
  registerUser
);

// Login existing user
// POST /api/auth/login
router.post(
  "/login",
  loginUser
);


// ======================================================
// EMAIL VERIFICATION ROUTES
// ======================================================

// Verify user's email using verification token
// GET /api/auth/verify-email?token=xxxxxxxx
router.get(
  "/verify-email",
  verifyEmail
);

// Resend verification email
// POST /api/auth/resend-verification
router.post(
  "/resend-verification",
  resendVerificationEmail
);

// Check whether logged-in user's email is verified
// Requires JWT Authentication
// GET /api/auth/verification-status
router.get(
  "/verification-status",
  protect,
  verificationStatus
);


// ======================================================
// PASSWORD RESET ROUTES
// ======================================================

// Send password reset email
// POST /api/auth/forgot-password
router.post(
  "/forgot-password",
  forgotPassword
);

// Reset password using reset token
// PATCH /api/auth/reset-password/:token
router.patch(
  "/reset-password/:token",
  resetPassword
);


// ======================================================
// USER PROFILE ROUTES
// ======================================================

// Get currently logged-in user's profile
// Requires JWT Authentication
// GET /api/auth/profile
// router.get(
//   "/profile",
//   protect,
//   getProfile
// );


// ======================================================
// EXPORT ROUTER
// ======================================================
export default router;