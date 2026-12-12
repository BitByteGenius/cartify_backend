import express from "express";
import {
  getCoupons,
  getCouponByCode,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  validateCouponOffer,
} from "../controllers/coupon.controller.js";
import {
  authorize,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";
import { validateCoupon } from "../validations/shop.validation.js";

const router = express.Router();

router.get("/", getCoupons);
router.post("/validate", validateCouponOffer);
router.get("/:code", getCouponByCode);
router.post(
  "/",
  protect,
  authorize("admin"),
  requirePermission("create"),
  validateRequest(validateCoupon),
  createCoupon
);
router.put(
  "/:id",
  protect,
  authorize("admin"),
  requirePermission("edit"),
  validateObjectIdParam("id"),
  updateCoupon
);
router.delete(
  "/:id",
  protect,
  authorize("admin"),
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteCoupon
);

export default router;
