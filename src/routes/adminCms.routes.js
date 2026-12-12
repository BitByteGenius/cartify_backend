import express from "express";
import {
  getAdminCmsPages,
  updateAdminCmsPage,
} from "../controllers/adminCms.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protect, authorizeAdmin);

router.get("/", requirePermission("view"), getAdminCmsPages);
router.put("/:slug", requirePermission("edit"), updateAdminCmsPage);

export default router;
