import express from "express";
import {
  getUserOrders,
  getOrderById,
  createOrder,
  updateOrderStatus,
} from "../controllers/order.controller.js";
import {
  authorize,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";
import {
  validateOrderCreate,
  validateOrderStatusUpdate,
} from "../validations/shop.validation.js";

const router = express.Router();

router.use(protect);

router.get("/", getUserOrders);
router.get("/:id", validateObjectIdParam("id"), getOrderById);
router.post("/", authorize("user"), validateRequest(validateOrderCreate), createOrder);
router.patch(
  "/:id/status",
  authorize("admin"),
  requirePermission("edit"),
  validateObjectIdParam("id"),
  validateRequest(validateOrderStatusUpdate),
  updateOrderStatus
);

export default router;
