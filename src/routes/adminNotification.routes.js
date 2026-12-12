import express from "express";
import {
  getAdminNotifications,
  postAdminNotification,
  postSendAdminNotification,
  removeAdminNotification,
} from "../controllers/adminNotification.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import { validateObjectIdParam } from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/", requirePermission("view"), getAdminNotifications);
router.post("/", requirePermission("create"), postAdminNotification);
router.post(
  "/:id/send",
  requirePermission("edit"),
  validateObjectIdParam("id"),
  postSendAdminNotification
);
router.delete(
  "/:id",
  requirePermission("delete"),
  validateObjectIdParam("id"),
  removeAdminNotification
);

export default router;
