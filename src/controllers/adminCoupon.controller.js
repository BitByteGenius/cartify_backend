import Coupon from "../models/coupon.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { recordAuditLog } from "../services/audit.service.js";

// GET /api/admin/coupons
export const getAdminCoupons = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status === "active") filter.isActive = true;
  else if (req.query.status === "inactive") filter.isActive = false;

  if (req.query.scope && ["global", "city", "category", "product"].includes(req.query.scope)) {
    filter.scope = req.query.scope;
  }

  if (req.query.cityId && String(req.query.cityId).trim()) {
    const cid = String(req.query.cityId).trim();
    filter.$or = [{ scope: "global" }, { cityIds: cid }];
  }

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [{ code: regex }, { title: regex }, { description: regex }];
  }

  const coupons = await Coupon.find(filter)
    .populate("cityIds", "name code")
    .sort({ createdAt: -1 })
    .lean();

  const now = new Date();
  let activeCampaigns = 0;
  let totalUsage = 0;
  let totalDiscountsGiven = 0;
  let revenueGenerated = 0;

  const formatted = coupons.map((c) => {
    const isExpired = c.expiryDate ? new Date(c.expiryDate) <= now : false;
    if (c.isActive && !isExpired) activeCampaigns += 1;
    totalUsage += Number(c.usedCount || 0);
    totalDiscountsGiven += Number(c.totalDiscountGiven || 0);
    revenueGenerated += Number(c.revenueGenerated || 0);

    return {
      ...c,
      id: String(c._id),
      cities: Array.isArray(c.cityIds)
        ? c.cityIds.map((city) => ({
            id: String(city._id || city),
            name: city.name || "",
            code: city.code || "",
          }))
        : [],
      cityIds: Array.isArray(c.cityIds)
        ? c.cityIds.map((city) => String(city._id || city))
        : [],
      productIds: Array.isArray(c.productIds)
        ? c.productIds.map((p) => String(p._id || p))
        : [],
    };
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Offers & coupons fetched successfully.",
    data: {
      items: formatted,
      summary: {
        totalCampaigns: formatted.length,
        activeCampaigns,
        totalUsage,
        totalDiscountsGiven: Math.round(totalDiscountsGiven * 100) / 100,
        revenueGenerated: Math.round(revenueGenerated * 100) / 100,
      },
    },
  });
});

// POST /api/admin/coupons
export const createAdminCoupon = asyncHandler(async (req, res) => {
  const {
    title = "",
    description = "",
    code,
    discountType = "fixed",
    discountValue,
    discountAmount,
    minAmount = 0,
    maxDiscountAmount = null,
    usageLimit = null,
    perCustomerLimit = 1,
    scope = "global",
    cityIds = [],
    categoryIds = [],
    productIds = [],
    startDate = null,
    expiryDate,
    isActive = true,
  } = req.body;

  const cleanCode = String(code).trim().toUpperCase();
  const exists = await Coupon.findOne({ code: cleanCode });
  if (exists) {
    throw new ApiError(HTTP_STATUS.CONFLICT, `Coupon code '${cleanCode}' already exists.`);
  }

  const val = Number(discountValue ?? discountAmount ?? 0);

  const coupon = await Coupon.create({
    title: String(title).trim(),
    description: String(description).trim(),
    code: cleanCode,
    discountType,
    discountValue: val,
    discountAmount: val,
    minAmount: Number(minAmount) || 0,
    maxDiscountAmount:
      maxDiscountAmount !== null && maxDiscountAmount !== ""
        ? Number(maxDiscountAmount)
        : null,
    usageLimit:
      usageLimit !== null && usageLimit !== "" ? Number(usageLimit) : null,
    perCustomerLimit: Math.max(Number(perCustomerLimit) || 1, 1),
    scope,
    cityIds: scope === "city" ? cityIds : [],
    categoryIds: scope === "category" ? categoryIds : [],
    productIds: scope === "product" ? productIds : [],
    startDate: startDate ? new Date(startDate) : null,
    expiryDate: new Date(expiryDate),
    isActive: Boolean(isActive),
  });

  await recordAuditLog({
    req,
    action: "COUPON_CREATED",
    entityType: "coupon",
    entityId: coupon._id,
    updatedValue: { code: coupon.code, discountType: coupon.discountType, scope: coupon.scope },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Offer & coupon created successfully.",
    data: coupon,
  });
});

// PUT /api/admin/coupons/:id
export const updateAdminCoupon = asyncHandler(async (req, res) => {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Coupon not found.");
  }

  const previous = coupon.toJSON();
  const {
    title,
    description,
    code,
    discountType,
    discountValue,
    discountAmount,
    minAmount,
    maxDiscountAmount,
    usageLimit,
    perCustomerLimit,
    scope,
    cityIds,
    categoryIds,
    productIds,
    startDate,
    expiryDate,
    isActive,
  } = req.body;

  if (title !== undefined) coupon.title = String(title).trim();
  if (description !== undefined) coupon.description = String(description).trim();
  if (code !== undefined) coupon.code = String(code).trim().toUpperCase();
  if (discountType !== undefined) coupon.discountType = discountType;
  if (discountValue !== undefined || discountAmount !== undefined) {
    const val = Number(discountValue ?? discountAmount);
    coupon.discountValue = val;
    coupon.discountAmount = val;
  }
  if (minAmount !== undefined) coupon.minAmount = Number(minAmount) || 0;
  if (maxDiscountAmount !== undefined) {
    coupon.maxDiscountAmount =
      maxDiscountAmount !== null && maxDiscountAmount !== ""
        ? Number(maxDiscountAmount)
        : null;
  }
  if (usageLimit !== undefined) {
    coupon.usageLimit =
      usageLimit !== null && usageLimit !== "" ? Number(usageLimit) : null;
  }
  if (perCustomerLimit !== undefined) {
    coupon.perCustomerLimit = Math.max(Number(perCustomerLimit) || 1, 1);
  }
  if (scope !== undefined) coupon.scope = scope;
  if (cityIds !== undefined) {
    coupon.cityIds = coupon.scope === "city" ? cityIds : [];
  }
  if (categoryIds !== undefined) {
    coupon.categoryIds = coupon.scope === "category" ? categoryIds : [];
  }
  if (productIds !== undefined) {
    coupon.productIds = coupon.scope === "product" ? productIds : [];
  }
  if (startDate !== undefined) {
    coupon.startDate = startDate ? new Date(startDate) : null;
  }
  if (expiryDate !== undefined) coupon.expiryDate = new Date(expiryDate);
  if (isActive !== undefined) coupon.isActive = Boolean(isActive);

  await coupon.save();

  await recordAuditLog({
    req,
    action: "COUPON_UPDATED",
    entityType: "coupon",
    entityId: coupon._id,
    previousValue: { code: previous.code, isActive: previous.isActive },
    updatedValue: { code: coupon.code, isActive: coupon.isActive },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Coupon updated successfully.",
    data: coupon,
  });
});

// PATCH /api/admin/coupons/:id/status
export const toggleAdminCouponStatus = asyncHandler(async (req, res) => {
  const coupon = await Coupon.findByIdAndUpdate(
    req.params.id,
    { isActive: Boolean(req.body.isActive) },
    { new: true }
  );
  if (!coupon) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Coupon not found.");
  }

  await recordAuditLog({
    req,
    action: "COUPON_STATUS_UPDATED",
    entityType: "coupon",
    entityId: coupon._id,
    updatedValue: { isActive: coupon.isActive },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: coupon.isActive ? "Coupon activated." : "Coupon deactivated.",
    data: coupon,
  });
});

// DELETE /api/admin/coupons/:id
export const deleteAdminCoupon = asyncHandler(async (req, res) => {
  const coupon = await Coupon.findByIdAndDelete(req.params.id);
  if (!coupon) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Coupon not found.");
  }

  await recordAuditLog({
    req,
    action: "COUPON_DELETED",
    entityType: "coupon",
    entityId: coupon._id,
    previousValue: { code: coupon.code },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Coupon deleted successfully.",
  });
});
