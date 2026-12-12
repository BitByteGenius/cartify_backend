import Banner from "../models/banner.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { recordAuditLog } from "../services/audit.service.js";

const resolveTargetScreen = ({ redirectType, redirectValue, targetScreen }) => {
  if (targetScreen && String(targetScreen).trim()) {
    return String(targetScreen).trim();
  }
  if (redirectType === "product" && redirectValue) {
    return `/product/${redirectValue}`;
  }
  if (redirectType === "category" && redirectValue) {
    return `/category/${redirectValue}`;
  }
  if (redirectValue && String(redirectValue).trim()) {
    return String(redirectValue).trim();
  }
  return "/store";
};

// GET /api/admin/banners
export const getAdminBanners = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status === "active") filter.active = true;
  else if (req.query.status === "inactive") filter.active = false;

  if (req.query.cityId && String(req.query.cityId).trim()) {
    const cid = String(req.query.cityId).trim();
    filter.$or = [{ isGlobal: true }, { cityIds: cid }];
  }

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [{ title: regex }, { subtitle: regex }, { targetScreen: regex }];
  }

  const banners = await Banner.find(filter)
    .populate("cityIds", "name code")
    .sort({ priority: -1, displayOrder: 1, createdAt: -1 })
    .lean();

  const formatted = banners.map((b) => ({
    ...b,
    id: String(b._id),
    cities: Array.isArray(b.cityIds)
      ? b.cityIds.map((c) => ({
          id: String(c._id || c),
          name: c.name || "",
          code: c.code || "",
        }))
      : [],
    cityIds: Array.isArray(b.cityIds)
      ? b.cityIds.map((c) => String(c._id || c))
      : [],
  }));

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Banners fetched successfully.",
    data: formatted,
  });
});

// POST /api/admin/banners
export const createAdminBanner = asyncHandler(async (req, res) => {
  const {
    title = "",
    subtitle = "",
    imageUrl,
    mobileImageUrl = "",
    redirectType = "screen",
    redirectValue = "",
    targetScreen,
    isGlobal = true,
    cityIds = [],
    startDate = null,
    expiryDate = null,
    priority = 0,
    displayOrder = 0,
    active = true,
  } = req.body;

  const banner = await Banner.create({
    title: String(title).trim(),
    subtitle: String(subtitle).trim(),
    imageUrl: String(imageUrl).trim(),
    mobileImageUrl: String(mobileImageUrl).trim(),
    redirectType,
    redirectValue: String(redirectValue).trim(),
    targetScreen: resolveTargetScreen({
      redirectType,
      redirectValue,
      targetScreen,
    }),
    isGlobal: Boolean(isGlobal),
    cityIds: Boolean(isGlobal) ? [] : cityIds,
    startDate: startDate ? new Date(startDate) : null,
    expiryDate: expiryDate ? new Date(expiryDate) : null,
    priority: Number(priority) || 0,
    displayOrder: Number(displayOrder) || 0,
    active: Boolean(active),
  });

  await recordAuditLog({
    req,
    action: "BANNER_CREATED",
    entityType: "banner",
    entityId: banner._id,
    updatedValue: { title: banner.title, isGlobal: banner.isGlobal },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Banner created successfully.",
    data: banner,
  });
});

// PUT /api/admin/banners/:id
export const updateAdminBanner = asyncHandler(async (req, res) => {
  const banner = await Banner.findById(req.params.id);
  if (!banner) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Banner not found.");
  }

  const previous = banner.toJSON();
  const {
    title,
    subtitle,
    imageUrl,
    mobileImageUrl,
    redirectType,
    redirectValue,
    targetScreen,
    isGlobal,
    cityIds,
    startDate,
    expiryDate,
    priority,
    displayOrder,
    active,
  } = req.body;

  if (title !== undefined) banner.title = String(title).trim();
  if (subtitle !== undefined) banner.subtitle = String(subtitle).trim();
  if (imageUrl !== undefined) banner.imageUrl = String(imageUrl).trim();
  if (mobileImageUrl !== undefined) {
    banner.mobileImageUrl = String(mobileImageUrl).trim();
  }
  if (redirectType !== undefined) banner.redirectType = redirectType;
  if (redirectValue !== undefined) {
    banner.redirectValue = String(redirectValue).trim();
  }
  if (targetScreen !== undefined || redirectValue !== undefined) {
    banner.targetScreen = resolveTargetScreen({
      redirectType: banner.redirectType,
      redirectValue: banner.redirectValue,
      targetScreen,
    });
  }
  if (isGlobal !== undefined) banner.isGlobal = Boolean(isGlobal);
  if (cityIds !== undefined) {
    banner.cityIds = banner.isGlobal ? [] : cityIds;
  }
  if (startDate !== undefined) {
    banner.startDate = startDate ? new Date(startDate) : null;
  }
  if (expiryDate !== undefined) {
    banner.expiryDate = expiryDate ? new Date(expiryDate) : null;
  }
  if (priority !== undefined) banner.priority = Number(priority) || 0;
  if (displayOrder !== undefined) banner.displayOrder = Number(displayOrder) || 0;
  if (active !== undefined) banner.active = Boolean(active);

  await banner.save();

  await recordAuditLog({
    req,
    action: "BANNER_UPDATED",
    entityType: "banner",
    entityId: banner._id,
    previousValue: { title: previous.title, active: previous.active },
    updatedValue: { title: banner.title, active: banner.active },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Banner updated successfully.",
    data: banner,
  });
});

// PATCH /api/admin/banners/:id/status
export const toggleAdminBannerStatus = asyncHandler(async (req, res) => {
  const banner = await Banner.findByIdAndUpdate(
    req.params.id,
    { active: Boolean(req.body.active) },
    { new: true }
  );
  if (!banner) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Banner not found.");
  }

  await recordAuditLog({
    req,
    action: "BANNER_STATUS_UPDATED",
    entityType: "banner",
    entityId: banner._id,
    updatedValue: { active: banner.active },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: banner.active ? "Banner activated." : "Banner deactivated.",
    data: banner,
  });
});

// DELETE /api/admin/banners/:id
export const deleteAdminBanner = asyncHandler(async (req, res) => {
  const banner = await Banner.findByIdAndDelete(req.params.id);
  if (!banner) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Banner not found.");
  }

  await recordAuditLog({
    req,
    action: "BANNER_DELETED",
    entityType: "banner",
    entityId: banner._id,
    previousValue: { title: banner.title },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Banner deleted successfully.",
  });
});
