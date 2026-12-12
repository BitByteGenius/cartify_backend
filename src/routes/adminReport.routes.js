import express from "express";
import { generateAdminReport } from "../controllers/adminReport.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/generate", requirePermission("view"), generateAdminReport);

export default router;
