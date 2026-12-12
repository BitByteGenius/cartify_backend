import express from "express";
import {
  createAdminCategory,
  deleteAdminCategory,
  getAdminCategories,
  reorderAdminCategories,
  updateAdminCategory,
} from "../controllers/adminCategory.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateAdminCategoryCreate,
  validateAdminCategoryReorder,
} from "../validations/admin.validation.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/", requirePermission("view"), getAdminCategories);
router.post(
  "/",
  requirePermission("create"),
  validateRequest(validateAdminCategoryCreate),
  createAdminCategory
);
router.patch(
  "/reorder",
  requirePermission("edit"),
  validateRequest(validateAdminCategoryReorder),
  reorderAdminCategories
);
router.put(
  "/:id",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  updateAdminCategory
);
router.delete(
  "/:id",
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteAdminCategory
);

export default router;
