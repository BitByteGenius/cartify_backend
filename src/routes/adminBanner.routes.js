import express from "express";
import {
  createAdminBanner,
  deleteAdminBanner,
  getAdminBanners,
  toggleAdminBannerStatus,
  updateAdminBanner,
} from "../controllers/adminBanner.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import { validateAdminBannerCreate } from "../validations/admin.validation.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/", requirePermission("view"), getAdminBanners);
router.post(
  "/",
  requirePermission("create"),
  validateRequest(validateAdminBannerCreate),
  createAdminBanner
);
router.put(
  "/:id",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  updateAdminBanner
);
router.patch(
  "/:id/status",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  toggleAdminBannerStatus
);
router.delete(
  "/:id",
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteAdminBanner
);

export default router;
