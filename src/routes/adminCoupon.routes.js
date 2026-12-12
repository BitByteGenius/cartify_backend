import express from "express";
import {
  createAdminCoupon,
  deleteAdminCoupon,
  getAdminCoupons,
  toggleAdminCouponStatus,
  updateAdminCoupon,
} from "../controllers/adminCoupon.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import { validateAdminCouponCreate } from "../validations/admin.validation.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/", requirePermission("view"), getAdminCoupons);
router.post(
  "/",
  requirePermission("create"),
  validateRequest(validateAdminCouponCreate),
  createAdminCoupon
);
router.put(
  "/:id",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  updateAdminCoupon
);
router.patch(
  "/:id/status",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  toggleAdminCouponStatus
);
router.delete(
  "/:id",
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteAdminCoupon
);

export default router;
