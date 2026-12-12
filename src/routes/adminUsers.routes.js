import express from "express";
import {
  createAdminUser,
  deleteAdminUser,
  listAdminUsers,
  toggleAdminUserStatus,
  updateAdminUser,
} from "../controllers/adminUsers.controller.js";
import {
  authorizeAdmin,
  protect,
  requireSuperAdmin,
} from "../middleware/auth.middleware.js";
import { validateObjectIdParam } from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin, requireSuperAdmin);

router.get("/", listAdminUsers);
router.post("/", createAdminUser);
router.put("/:id", validateObjectIdParam("id"), updateAdminUser);
router.patch("/:id/status", validateObjectIdParam("id"), toggleAdminUserStatus);
router.delete("/:id", validateObjectIdParam("id"), deleteAdminUser);

export default router;
