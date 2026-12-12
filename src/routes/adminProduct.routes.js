import express from "express";
import {
  createAdminProduct,
  deleteAdminProduct,
  getAdminProducts,
  toggleAdminProductFeatured,
  toggleAdminProductStatus,
  updateAdminProduct,
  updateAdminProductApproval,
  uploadAdminImages,
} from "../controllers/adminProduct.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import upload from "../middleware/upload.middleware.js";
import {
  validateAdminProductApproval,
  validateAdminProductCreate,
} from "../validations/admin.validation.js";
import { validateProductStatusToggle } from "../validations/shop.validation.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.post(
  "/upload-images",
  requirePermission("create"),
  upload.array("images", 5),
  uploadAdminImages
);
router.get("/", requirePermission("view"), getAdminProducts);
router.post(
  "/",
  requirePermission("create"),
  validateRequest(validateAdminProductCreate),
  createAdminProduct
);
router.put(
  "/:id",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  updateAdminProduct
);
router.patch(
  "/:id/approval",
  requirePermission("approve"),
  validateObjectIdParam("id"),
  validateRequest(validateAdminProductApproval),
  updateAdminProductApproval
);
router.patch(
  "/:id/status",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateProductStatusToggle),
  toggleAdminProductStatus
);
router.patch(
  "/:id/featured",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  toggleAdminProductFeatured
);
router.delete(
  "/:id",
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteAdminProduct
);

export default router;
