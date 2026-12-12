import express from "express";
import {
  getCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
} from "../controllers/category.controller.js";
import {
  authorize,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";
import { validateCategory } from "../validations/shop.validation.js";

const router = express.Router();

router.get("/", getCategories);
router.get("/:id", validateObjectIdParam("id"), getCategoryById);
router.post(
  "/",
  protect,
  authorize("admin"),
  requirePermission("create"),
  validateRequest(validateCategory),
  createCategory
);
router.put(
  "/:id",
  protect,
  authorize("admin"),
  requirePermission("edit"),
  validateObjectIdParam("id"),
  updateCategory
);
router.delete(
  "/:id",
  protect,
  authorize("admin"),
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteCategory
);

export default router;
