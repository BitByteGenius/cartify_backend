import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import {
  createAdminNotification,
  deleteAdminNotification,
  listAdminNotifications,
  sendExistingNotification,
} from "../services/adminNotification.service.js";

export const getAdminNotifications = asyncHandler(async (req, res) => {
  const { items, pagination } = await listAdminNotifications({
    page: req.query.page,
    limit: req.query.limit,
    status: req.query.status,
    targetAudience: req.query.targetAudience,
    cityId: req.query.cityId,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Notifications fetched successfully.",
    data: items,
    pagination,
  });
});

export const postAdminNotification = asyncHandler(async (req, res) => {
  const notification = await createAdminNotification({
    body: req.body,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Notification created successfully.",
    data: notification,
  });
});

export const postSendAdminNotification = asyncHandler(async (req, res) => {
  const notification = await sendExistingNotification({
    id: req.params.id,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Notification dispatched successfully.",
    data: notification,
  });
});

export const removeAdminNotification = asyncHandler(async (req, res) => {
  await deleteAdminNotification({
    id: req.params.id,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Notification deleted successfully.",
  });
});
