import express from "express";
import {
  getAdminCustomerById,
  getAdminCustomers,
  toggleAdminCustomerBlock,
} from "../controllers/adminCustomer.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/", requirePermission("view"), getAdminCustomers);
router.get(
  "/:id",
  requirePermission("view"),
  validateObjectIdParam("id"),
  getAdminCustomerById
);
router.patch(
  "/:id/block",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest((req) =>
    typeof req.body?.isBlocked !== "boolean"
      ? ["isBlocked must be a boolean"]
      : []
  ),
  toggleAdminCustomerBlock
);

export default router;
