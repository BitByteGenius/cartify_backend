import express from "express";
import {
  changeAdminVendorCity,
  createAdminVendor,
  deleteAdminVendor,
  getAdminVendorById,
  getAdminVendors,
  resetAdminVendorPassword,
  updateAdminVendor,
  updateAdminVendorPermissions,
  updateAdminVendorStatus,
} from "../controllers/adminVendor.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateVendorCityChange,
  validateVendorCreate,
  validateVendorPermissionsUpdate,
  validateVendorResetPassword,
  validateVendorStatusUpdate,
  validateVendorUpdate,
} from "../validations/admin.validation.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/", requirePermission("view"), getAdminVendors);
router.post(
  "/",
  requirePermission("create"),
  validateRequest(validateVendorCreate),
  createAdminVendor
);
router.get(
  "/:id",
  requirePermission("view"),
  validateObjectIdParam("id"),
  getAdminVendorById
);
router.put(
  "/:id",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateVendorUpdate),
  updateAdminVendor
);
router.patch(
  "/:id/status",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateVendorStatusUpdate),
  updateAdminVendorStatus
);
router.patch(
  "/:id/permissions",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateVendorPermissionsUpdate),
  updateAdminVendorPermissions
);
router.patch(
  "/:id/city",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateVendorCityChange),
  changeAdminVendorCity
);
router.patch(
  "/:id/reset-password",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateVendorResetPassword),
  resetAdminVendorPassword
);
router.delete(
  "/:id",
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteAdminVendor
);

export default router;
