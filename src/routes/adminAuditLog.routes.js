import express from "express";
import { listAdminAuditLogs } from "../controllers/adminAuditLog.controller.js";
import {
  authorizeAdmin,
  protect,
  requireSuperAdmin,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protect, authorizeAdmin, requireSuperAdmin);

router.get("/", listAdminAuditLogs);

export default router;
