import mongoose from "mongoose";
import AdminAnnouncement from "../models/adminAnnouncement.model.js";
import City from "../models/city.model.js";
import { getOrCreateMarketplaceSettings } from "../models/marketplaceSettings.model.js";
import Notification from "../models/notification.model.js";
import User from "../models/user.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import { recordAuditLog } from "./audit.service.js";

const dispatchAnnouncement = async (announcement) => {
  const settings = await getOrCreateMarketplaceSettings();
  const fcmEnabled = Boolean(settings.notificationConfig?.fcmEnabled);

  const cityFilter = announcement.cityId ? { _id: { $exists: true } } : {};
  let recipientCount = 0;
  let deliveredCount = 0;

  if (
    announcement.targetAudience === "all" ||
    announcement.targetAudience === "vendors"
  ) {
    const vendorFilter = { role: "vendor", isActive: true };
    if (announcement.cityId) {
      vendorFilter.assignedCity = announcement.cityId;
    }
    const vendors = await User.find(vendorFilter)
      .select("_id assignedCity")
      .lean();
    const docs = vendors
      .filter((v) => v.assignedCity || announcement.cityId)
      .map((v) => ({
        vendorId: v._id,
        cityId: v.assignedCity || announcement.cityId,
        type: "admin_announcement",
        title: announcement.title,
        message: announcement.message,
        referenceId: String(announcement._id),
      }));

    if (docs.length > 0) {
      await Notification.insertMany(docs);
      deliveredCount += docs.length;
    }
    recipientCount += vendors.length;
  }

  if (
    announcement.targetAudience === "all" ||
    announcement.targetAudience === "customers"
  ) {
    const custFilter = { role: "user", isActive: true, ...cityFilter };
    if (announcement.cityId) {
      custFilter.selectedCityId = announcement.cityId;
    }
    const custCount = await User.countDocuments(custFilter);
    recipientCount += custCount;
    if (fcmEnabled) {
      deliveredCount += custCount;
    }
  }

  if (
    announcement.targetAudience === "all" ||
    announcement.targetAudience === "riders"
  ) {
    const riderFilter = { role: "rider", isActive: true };
    if (announcement.cityId) {
      riderFilter.assignedCity = announcement.cityId;
    }
    const riderCount = await User.countDocuments(riderFilter);
    recipientCount += riderCount;
    if (fcmEnabled) {
      deliveredCount += riderCount;
    }
  }

  announcement.status = "sent";
  announcement.sentAt = new Date();
  announcement.recipientCount = recipientCount;
  announcement.deliveredCount = deliveredCount;
  announcement.deliveryChannel = fcmEnabled ? "fcm_and_in_app" : "in_app";
  await announcement.save();
  return announcement;
};

export const listAdminNotifications = async ({
  page = 1,
  limit = 20,
  status,
  targetAudience,
  cityId,
} = {}) => {
  const safePage = Math.max(Number(page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const filter = {};
  if (status && status !== "all") filter.status = status;
  if (targetAudience && targetAudience !== "all_filter") {
    filter.targetAudience = targetAudience;
  }
  if (cityId && mongoose.isValidObjectId(cityId)) filter.cityId = cityId;

  const [total, items] = await Promise.all([
    AdminAnnouncement.countDocuments(filter),
    AdminAnnouncement.find(filter)
      .populate("cityId", "name code")
      .populate("createdBy", "firstName lastName email")
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
  ]);

  return {
    items: items.map((n) => ({
      id: String(n._id),
      title: n.title,
      message: n.message,
      notificationType: n.notificationType,
      targetAudience: n.targetAudience,
      cityId: n.cityId?._id ? String(n.cityId._id) : null,
      cityName: n.cityId?.name || "All Cities",
      status: n.status,
      scheduledFor: n.scheduledFor || null,
      sentAt: n.sentAt || null,
      recipientCount: Number(n.recipientCount || 0),
      deliveredCount: Number(n.deliveredCount || 0),
      deliveryChannel: n.deliveryChannel || "in_app",
      createdAt: n.createdAt,
    })),
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    },
  };
};

export const createAdminNotification = async ({ body, admin, req }) => {
  const {
    title,
    message,
    notificationType = "global_announcement",
    targetAudience = "all",
    cityId = null,
    sendImmediately = true,
    scheduledFor = null,
  } = body;

  if (!String(title || "").trim() || !String(message || "").trim()) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Notification title and message are required."
    );
  }

  let validCityId = null;
  if (cityId) {
    if (!mongoose.isValidObjectId(cityId)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Invalid cityId.");
    }
    const city = await City.findById(cityId);
    if (!city) throw new ApiError(HTTP_STATUS.NOT_FOUND, "City not found.");
    validCityId = city._id;
  }

  const parsedSchedule = scheduledFor ? new Date(scheduledFor) : null;
  const shouldSendNow = Boolean(sendImmediately) && (!parsedSchedule || parsedSchedule <= new Date());

  const announcement = await AdminAnnouncement.create({
    title: String(title).trim(),
    message: String(message).trim(),
    notificationType,
    targetAudience,
    cityId: validCityId,
    status: shouldSendNow ? "draft" : "scheduled",
    scheduledFor: parsedSchedule,
    createdBy: admin._id,
  });

  if (shouldSendNow) {
    await dispatchAnnouncement(announcement);
  }

  await recordAuditLog({
    adminId: admin._id,
    action: "ADMIN_NOTIFICATION_CREATED",
    entityType: "notification",
    entityId: String(announcement._id),
    updatedValue: {
      title: announcement.title,
      targetAudience: announcement.targetAudience,
      cityId: validCityId ? String(validCityId) : null,
      status: announcement.status,
    },
    req,
  });

  return announcement;
};

export const sendExistingNotification = async ({ id, admin, req }) => {
  const announcement = await AdminAnnouncement.findById(id);
  if (!announcement) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Notification not found.");
  }
  if (announcement.status === "sent") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Notification has already been sent."
    );
  }

  await dispatchAnnouncement(announcement);

  await recordAuditLog({
    adminId: admin._id,
    action: "ADMIN_NOTIFICATION_SENT",
    entityType: "notification",
    entityId: String(announcement._id),
    updatedValue: {
      recipientCount: announcement.recipientCount,
      deliveredCount: announcement.deliveredCount,
    },
    req,
  });

  return announcement;
};

export const deleteAdminNotification = async ({ id, admin, req }) => {
  const existing = await AdminAnnouncement.findById(id);
  if (!existing) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Notification not found.");
  }
  await AdminAnnouncement.deleteOne({ _id: existing._id });
  await recordAuditLog({
    adminId: admin._id,
    action: "ADMIN_NOTIFICATION_DELETED",
    entityType: "notification",
    entityId: String(existing._id),
    previousValue: { title: existing.title, status: existing.status },
    req,
  });
};
