import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import {
  approveSettlementRecord,
  buildAdminFinanceCsvReport,
  createSettlementRecord,
  getAdminFinanceSummary,
  getCommissionOverview,
  getVendorFinanceDetail,
  listSettlements,
  markSettlementPaidRecord,
  rejectSettlementRecord,
  updateCityCommission,
  updateGlobalCommission,
  updateVendorCommission,
} from "../services/adminFinance.service.js";

// GET /api/admin/finance/summary
export const getFinanceSummary = asyncHandler(async (req, res) => {
  const data = await getAdminFinanceSummary({
    period: req.query.period || "30d",
    from: req.query.from,
    to: req.query.to,
    cityId: req.query.cityId,
    vendorId: req.query.vendorId,
    search: req.query.search,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor-wise financial overview fetched successfully.",
    data,
  });
});

// GET /api/admin/finance/vendors/:vendorId
export const getVendorFinance = asyncHandler(async (req, res) => {
  const data = await getVendorFinanceDetail({
    vendorId: req.params.vendorId,
    weeks: Number(req.query.weeks) || 8,
    months: Number(req.query.months) || 6,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor finance and settlement details fetched successfully.",
    data,
  });
});

// GET /api/admin/finance/commissions
export const getCommissions = asyncHandler(async (_req, res) => {
  const data = await getCommissionOverview();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Commission settings fetched successfully.",
    data,
  });
});

// PATCH /api/admin/finance/commissions/global
export const patchGlobalCommission = asyncHandler(async (req, res) => {
  const updated = await updateGlobalCommission({
    commissionType: req.body.commissionType,
    commissionValue: req.body.commissionValue,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Global commission updated successfully.",
    data: updated,
  });
});

// PATCH /api/admin/finance/commissions/city/:cityId
export const patchCityCommission = asyncHandler(async (req, res) => {
  const city = await updateCityCommission({
    cityId: req.params.cityId,
    isActive: req.body.isActive,
    commissionType: req.body.commissionType,
    commissionValue: req.body.commissionValue,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "City commission updated successfully.",
    data: city,
  });
});

// PATCH /api/admin/finance/commissions/vendor/:vendorId
export const patchVendorCommission = asyncHandler(async (req, res) => {
  const vendor = await updateVendorCommission({
    vendorId: req.params.vendorId,
    useCustomCommission: req.body.useCustomCommission,
    commissionType: req.body.commissionType,
    commissionValue: req.body.commissionValue,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor commission updated successfully.",
    data: vendor.toSafeJSON(),
  });
});

// GET /api/admin/finance/settlements
export const getSettlements = asyncHandler(async (req, res) => {
  const { items, pagination } = await listSettlements({
    page: req.query.page,
    limit: req.query.limit,
    status: req.query.status,
    cityId: req.query.cityId,
    vendorId: req.query.vendorId,
    search: req.query.search,
    from: req.query.from,
    to: req.query.to,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Settlements fetched successfully.",
    data: items,
    pagination,
  });
});

// POST /api/admin/finance/settlements
export const postSettlement = asyncHandler(async (req, res) => {
  const settlement = await createSettlementRecord({
    vendorId: req.body.vendorId,
    amount: req.body.amount,
    paymentMethod: req.body.paymentMethod,
    orderIds: req.body.orderIds,
    notes: req.body.notes,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Settlement record created successfully.",
    data: settlement,
  });
});

// PATCH /api/admin/finance/settlements/:id/approve
export const approveSettlement = asyncHandler(async (req, res) => {
  const settlement = await approveSettlementRecord({
    settlementId: req.params.id,
    notes: req.body.notes,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Settlement approved successfully.",
    data: settlement,
  });
});

// PATCH /api/admin/finance/settlements/:id/pay
export const paySettlement = asyncHandler(async (req, res) => {
  const settlement = await markSettlementPaidRecord({
    settlementId: req.params.id,
    referenceId: req.body.referenceId,
    paymentMethod: req.body.paymentMethod,
    notes: req.body.notes,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Settlement marked as paid successfully.",
    data: settlement,
  });
});

// PATCH /api/admin/finance/settlements/:id/reject
export const rejectSettlement = asyncHandler(async (req, res) => {
  const settlement = await rejectSettlementRecord({
    settlementId: req.params.id,
    reason: req.body.reason,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Settlement marked as failed.",
    data: settlement,
  });
});

// GET /api/admin/finance/reports/export
export const exportFinanceReport = asyncHandler(async (req, res) => {
  const report = await buildAdminFinanceCsvReport({
    period: req.query.period || "30d",
    from: req.query.from,
    to: req.query.to,
    cityId: req.query.cityId,
    vendorId: req.query.vendorId,
  });

  if (req.query.format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${report.filename}"`
    );
    return res.status(HTTP_STATUS.OK).send(report.csv);
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Financial report generated successfully.",
    data: report,
  });
});
