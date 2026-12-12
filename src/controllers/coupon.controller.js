import mongoose from "mongoose";
import Coupon from "../models/coupon.model.js";
import CouponUsage from "../models/couponUsage.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { computeOfferDiscount } from "../services/adminCoupon.service.js";

// GET /api/coupons/:code
export const getCouponByCode = asyncHandler(async (req, res) => {
  const code = String(req.params.code || "").trim().toUpperCase();
  const coupon = await Coupon.findOne({ code });

  const orderAmount = Number(req.query.amount || 0);
  const cityId = req.query.cityId || null;
  const discountAmount = computeOfferDiscount({
    coupon,
    orderAmount,
    cityId,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Coupon validated successfully.",
    data: {
      ...coupon.toJSON(),
      computedDiscount: discountAmount,
    },
  });
});

// POST /api/coupons/validate
export const validateCouponOffer = asyncHandler(async (req, res) => {
  const code = String(req.body.code || "").trim().toUpperCase();
  const coupon = await Coupon.findOne({ code });

  let customerUsageCount = 0;
  if (req.user && coupon) {
    customerUsageCount = await CouponUsage.countDocuments({
      couponId: coupon._id,
      userId: req.user._id,
    });
  }

  const computedDiscount = computeOfferDiscount({
    coupon,
    orderAmount: Number(req.body.orderAmount || 0),
    cityId: req.body.cityId || null,
    categoryIds: Array.isArray(req.body.categoryIds) ? req.body.categoryIds : [],
    productIds: Array.isArray(req.body.productIds) ? req.body.productIds : [],
    customerUsageCount,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Coupon validated successfully.",
    data: {
      coupon: coupon.toJSON(),
      computedDiscount,
    },
  });
});

// GET /api/coupons
export const getCoupons = asyncHandler(async (req, res) => {
  const now = new Date();
  const filter = {
    isActive: true,
    expiryDate: { $gt: now },
    $and: [{ $or: [{ startDate: null }, { startDate: { $lte: now } }] }],
  };

  if (req.query.cityId && mongoose.Types.ObjectId.isValid(String(req.query.cityId))) {
    const cid = new mongoose.Types.ObjectId(String(req.query.cityId));
    filter.$and.push({
      $or: [{ scope: { $ne: "city" } }, { cityIds: cid }],
    });
  }

  const coupons = await Coupon.find(filter).sort({ createdAt: -1 });
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Coupons fetched successfully.",
    data: coupons,
  });
});

// POST /api/coupons
export const createCoupon = asyncHandler(async (req, res) => {
  const { code, discountAmount, minAmount = 0, isActive = true, expiryDate } =
    req.body;

  const coupon = await Coupon.create({
    code: code.trim().toUpperCase(),
    discountAmount: Number(discountAmount),
    minAmount: Number(minAmount),
    isActive: Boolean(isActive),
    expiryDate: new Date(expiryDate),
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Coupon created successfully.",
    data: coupon,
  });
});

// PUT /api/coupons/:id
export const updateCoupon = asyncHandler(async (req, res) => {
  const allowed = [
    "code",
    "discountAmount",
    "minAmount",
    "isActive",
    "expiryDate",
  ];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  const coupon = await Coupon.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  });

  if (!coupon) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Coupon not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Coupon updated successfully.",
    data: coupon,
  });
});

// DELETE /api/coupons/:id
export const deleteCoupon = asyncHandler(async (req, res) => {
  const coupon = await Coupon.findByIdAndDelete(req.params.id);
  if (!coupon) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Coupon not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Coupon deleted successfully.",
  });
});
