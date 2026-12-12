import express from "express";
import {
  getAdminDeliveries,
  getAdminRiderDetail,
  getAdminRiders,
  patchAdminRiderStatus,
  patchAssignDeliveryRider,
  postAdminRider,
  putAdminRider,
} from "../controllers/adminRider.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import { validateObjectIdParam } from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/deliveries", requirePermission("view"), getAdminDeliveries);
router.patch(
  "/deliveries/:orderId/assign",
  requirePermission("edit"),
  validateObjectIdParam("orderId"),
  patchAssignDeliveryRider
);

router.get("/", requirePermission("view"), getAdminRiders);
router.post("/", requirePermission("create"), postAdminRider);
router.get(
  "/:id",
  requirePermission("view"),
  validateObjectIdParam("id"),
  getAdminRiderDetail
);
router.put(
  "/:id",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  putAdminRider
);
router.patch(
  "/:id/status",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  patchAdminRiderStatus
);

export default router;
