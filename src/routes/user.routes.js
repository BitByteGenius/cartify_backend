import express from "express";
import {
  getUserProfile,
  updateProfile,
  updateSelectedCity,
  updateSingleField,
  uploadProfileImage,
  deleteAccount,
} from "../controllers/user.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import upload from "../middleware/upload.middleware.js";
import { validateRequest, isValidObjectId } from "../validations/validate.js";
import { validateProfileUpdate } from "../validations/user.validation.js";

const router = express.Router();

router.get("/profile", protect, getUserProfile);
router.put(
  "/profile",
  protect,
  validateRequest(validateProfileUpdate),
  updateProfile
);
router.patch(
  "/profile",
  protect,
  validateRequest(validateProfileUpdate),
  updateSingleField
);
router.post(
  "/profile/image",
  protect,
  upload.single("image"),
  uploadProfileImage
);
router.patch(
  "/city",
  protect,
  validateRequest((req) =>
    !isValidObjectId(req.body?.cityId) ? ["Valid cityId is required"] : []
  ),
  updateSelectedCity
);
router.delete("/profile", protect, deleteAccount);

export default router;
