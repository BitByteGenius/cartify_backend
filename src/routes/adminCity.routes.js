import express from "express";
import {
  assignCityVendors,
  createAdminCity,
  deleteAdminCity,
  getAdminCities,
  getAdminCityById,
  getCityVendorOptions,
  toggleAdminCityStatus,
  updateAdminCity,
} from "../controllers/adminCity.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateCityCreate,
  validateCityStatusToggle,
  validateCityUpdate,
  validateCityVendorsAssign,
} from "../validations/admin.validation.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/vendor-options", requirePermission("view"), getCityVendorOptions);
router.get("/", requirePermission("view"), getAdminCities);
router.post(
  "/",
  requirePermission("create"),
  validateRequest(validateCityCreate),
  createAdminCity
);
router.get(
  "/:id",
  requirePermission("view"),
  validateObjectIdParam("id"),
  getAdminCityById
);
router.put(
  "/:id",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateCityUpdate),
  updateAdminCity
);
router.patch(
  "/:id/status",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateCityStatusToggle),
  toggleAdminCityStatus
);
router.put(
  "/:id/vendors",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateCityVendorsAssign),
  assignCityVendors
);
router.delete(
  "/:id",
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteAdminCity
);

export default router;
