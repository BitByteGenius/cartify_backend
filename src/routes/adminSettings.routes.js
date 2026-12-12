import express from "express";
import {
  getAdminSettings,
  updateAdminSettings,
} from "../controllers/adminSettings.controller.js";
import {
  authorizeAdmin,
  protect,
  requireSuperAdmin,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protect, authorizeAdmin, requireSuperAdmin);

router.get("/", getAdminSettings);
router.put("/", updateAdminSettings);

export default router;
