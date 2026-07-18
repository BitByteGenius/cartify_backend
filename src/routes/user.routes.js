import express from "express";

// ======================================================
// USER CONTROLLER
// ======================================================
import {
  getUserProfile,
  updateProfile,
  updateSingleField,
  uploadProfileImage,
  deleteAccount,
} from "../controllers/user.controller.js";

// ======================================================
// MIDDLEWARE
// ======================================================

// Protect routes using JWT Authentication
import { protect } from "../middleware/auth.middleware.js";

// Multer middleware for image upload
import upload from "../middleware/upload.middleware.js";

// ======================================================
// ROUTER
// ======================================================
const router = express.Router();


// ======================================================
// USER PROFILE ROUTES
// ======================================================

// GET Logged-in User Profile
// GET /api/users/profile
router.get(
  "/profile",
  protect,
  getUserProfile
);

// Update Complete Profile
// PUT /api/users/profile
router.put(
  "/profile",
  protect,
  updateProfile
);

// Update Single Field
// Example:
// {
//   "firstName": "Rahul"
// }
// PATCH /api/users/profile
router.patch(
  "/profile",
  protect,
  updateSingleField
);


// ======================================================
// PROFILE IMAGE ROUTES
// ======================================================

// Upload Profile Picture
// POST /api/users/profile/image
//
// Body (multipart/form-data)
// image : File
router.post(
  "/profile/image",
  protect,
  upload.single("image"),
  uploadProfileImage
);


// ======================================================
// ACCOUNT ROUTES
// ======================================================

// Delete Logged-in User Account
// DELETE /api/users/profile
router.delete(
  "/profile",
  protect,
  deleteAccount
);


// ======================================================
// EXPORT ROUTER
// ======================================================
export default router;