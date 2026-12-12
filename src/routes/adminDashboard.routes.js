import express from "express";
import { getAdminDashboard } from "../controllers/adminDashboard.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/", requirePermission("view"), getAdminDashboard);

export default router;
