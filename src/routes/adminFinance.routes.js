import express from "express";
import {
  approveSettlement,
  exportFinanceReport,
  getCommissions,
  getFinanceSummary,
  getSettlements,
  getVendorFinance,
  patchCityCommission,
  patchGlobalCommission,
  patchVendorCommission,
  paySettlement,
  postSettlement,
  rejectSettlement,
} from "../controllers/adminFinance.controller.js";
import {
  authorizeAdmin,
  protect,
  requirePermission,
} from "../middleware/auth.middleware.js";
import { validateObjectIdParam } from "../validations/validate.js";

const router = express.Router();

router.use(protect, authorizeAdmin, requirePermission("finance"));

router.get("/summary", getFinanceSummary);
router.get(
  "/vendors/:vendorId",
  validateObjectIdParam("vendorId"),
  getVendorFinance
);
router.get("/commissions", getCommissions);
router.patch("/commissions/global", patchGlobalCommission);
router.patch(
  "/commissions/city/:cityId",
  validateObjectIdParam("cityId"),
  patchCityCommission
);
router.patch(
  "/commissions/vendor/:vendorId",
  validateObjectIdParam("vendorId"),
  patchVendorCommission
);

router.get("/settlements", getSettlements);
router.post("/settlements", postSettlement);
router.patch(
  "/settlements/:id/approve",
  validateObjectIdParam("id"),
  approveSettlement
);
router.patch(
  "/settlements/:id/pay",
  validateObjectIdParam("id"),
  paySettlement
);
router.patch(
  "/settlements/:id/reject",
  validateObjectIdParam("id"),
  rejectSettlement
);

router.get("/reports/export", exportFinanceReport);

export default router;
