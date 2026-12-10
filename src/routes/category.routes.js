import express from "express";
import {
  getCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
} from "../controllers/category.controller.js";
import { authorize, protect } from "../middleware/auth.middleware.js";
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
  validateRequest(validateCategory),
  createCategory
);
router.put(
  "/:id",
  protect,
  authorize("admin"),
  validateObjectIdParam("id"),
  updateCategory
);
router.delete(
  "/:id",
  protect,
  authorize("admin"),
  validateObjectIdParam("id"),
  deleteCategory
);

export default router;
