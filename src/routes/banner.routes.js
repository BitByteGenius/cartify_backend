import express from "express";
import {
  getBanners,
  createBanner,
  updateBanner,
  deleteBanner,
} from "../controllers/banner.controller.js";
import {
  authorize,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";
import { validateBanner } from "../validations/shop.validation.js";

const router = express.Router();

router.get("/", getBanners);
router.post(
  "/",
  protect,
  authorize("admin"),
  requirePermission("create"),
  validateRequest(validateBanner),
  createBanner
);
router.put(
  "/:id",
  protect,
  authorize("admin"),
  requirePermission("edit"),
  validateObjectIdParam("id"),
  updateBanner
);
router.delete(
  "/:id",
  protect,
  authorize("admin"),
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteBanner
);

export default router;
