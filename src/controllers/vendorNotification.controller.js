import Notification from "../models/notification.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";

// GET /api/vendor/notifications
export const getVendorNotifications = asyncHandler(async (req, res) => {
  const scope = {
    vendorId: req.vendor._id,
    cityId: req.cityId,
  };
  const filter = { ...scope };

  const typeFilter = String(req.query.type || "all").toLowerCase();
  if (typeFilter === "orders") {
    filter.type = { $in: ["new_order", "order_cancelled"] };
  } else if (typeFilter === "stock") {
    filter.type = { $in: ["low_stock", "out_of_stock"] };
  } else if (typeFilter === "payments") {
    filter.type = { $in: ["payment_update", "settlement_update"] };
  } else if (typeFilter === "admin") {
    filter.type = "admin_announcement";
  } else if (typeFilter !== "all" && typeFilter) {
    filter.type = typeFilter;
  }

  if (req.query.unreadOnly === "true") {
    filter.isRead = false;
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);
  const skip = (page - 1) * limit;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...scope, isRead: false }),
  ]);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Notifications fetched successfully.",
    data: {
      items,
      unreadCount,
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// PATCH /api/vendor/notifications/:id/read
export const markVendorNotificationRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    {
      _id: req.params.id,
      vendorId: req.vendor._id,
      cityId: req.cityId,
    },
    { isRead: true },
    { new: true }
  );

  if (!notification) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Notification not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Notification marked as read.",
    data: notification,
  });
});

// PATCH /api/vendor/notifications/read-all
export const markAllVendorNotificationsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    {
      vendorId: req.vendor._id,
      cityId: req.cityId,
      isRead: false,
    },
    { $set: { isRead: true } }
  );

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "All notifications marked as read.",
  });
});
