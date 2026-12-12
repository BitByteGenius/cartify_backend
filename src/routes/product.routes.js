import express from "express";
import {
  getProducts,
  getBrands,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../controllers/product.controller.js";
import {
  authorize,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";
import { validateProduct } from "../validations/shop.validation.js";

const router = express.Router();

router.get("/", getProducts);
router.get("/brands", getBrands);
router.get("/:id", validateObjectIdParam("id"), getProductById);
router.post(
  "/",
  protect,
  authorize("admin"),
  requirePermission("create"),
  validateRequest(validateProduct),
  createProduct
);
router.put(
  "/:id",
  protect,
  authorize("admin"),
  requirePermission("edit"),
  validateObjectIdParam("id"),
  updateProduct
);
router.delete(
  "/:id",
  protect,
  authorize("admin"),
  requirePermission("delete"),
  validateObjectIdParam("id"),
  deleteProduct
);

export default router;
