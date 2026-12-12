import mongoose from "mongoose";
import Banner from "../models/banner.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";

const normalizeBannerPayload = (body = {}) => ({
  imageUrl: body.imageUrl ?? body.ImageUrl,
  targetScreen: body.targetScreen ?? body.TargetScreen,
  active: body.active ?? body.Active,
});

// GET /api/banners
export const getBanners = asyncHandler(async (req, res) => {
  const filter = {};
  const andConditions = [];
  const now = new Date();

  if (req.query.active !== undefined) {
    filter.active = req.query.active === "true";
  }

  if (req.query.active === "true" || req.query.cityId) {
    andConditions.push({
      $or: [{ startDate: null }, { startDate: { $lte: now } }],
    });
    andConditions.push({
      $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }],
    });
  }

  if (req.query.cityId && mongoose.Types.ObjectId.isValid(String(req.query.cityId))) {
    const cid = new mongoose.Types.ObjectId(String(req.query.cityId));
    andConditions.push({
      $or: [{ isGlobal: true }, { cityIds: cid }],
    });
  }

  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  const banners = await Banner.find(filter).sort({
    priority: -1,
    displayOrder: 1,
    createdAt: -1,
  });
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Banners fetched successfully.",
    data: banners,
  });
});

// POST /api/banners
export const createBanner = asyncHandler(async (req, res) => {
  const payload = normalizeBannerPayload(req.body);
  const banner = await Banner.create({
    imageUrl: payload.imageUrl.trim(),
    targetScreen: payload.targetScreen.trim(),
    active: payload.active ?? true,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Banner created successfully.",
    data: banner,
  });
});

// PUT /api/banners/:id
export const updateBanner = asyncHandler(async (req, res) => {
  const payload = normalizeBannerPayload(req.body);
  const updates = {};
  if (payload.imageUrl !== undefined) updates.imageUrl = payload.imageUrl.trim();
  if (payload.targetScreen !== undefined)
    updates.targetScreen = payload.targetScreen.trim();
  if (payload.active !== undefined) updates.active = Boolean(payload.active);

  const banner = await Banner.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  });

  if (!banner) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Banner not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Banner updated successfully.",
    data: banner,
  });
});

// DELETE /api/banners/:id
export const deleteBanner = asyncHandler(async (req, res) => {
  const banner = await Banner.findByIdAndDelete(req.params.id);
  if (!banner) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Banner not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Banner deleted successfully.",
  });
});
