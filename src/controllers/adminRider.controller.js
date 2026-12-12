import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import {
  assignRiderToDelivery,
  createRiderAccount,
  getRiderDetailAndHistory,
  listDeliveryAssignments,
  listRiders,
  toggleRiderStatus,
  updateRiderProfile,
} from "../services/adminRider.service.js";

export const getAdminRiders = asyncHandler(async (req, res) => {
  const { items, pagination } = await listRiders({
    page: req.query.page,
    limit: req.query.limit,
    search: req.query.search,
    cityId: req.query.cityId,
    status: req.query.status,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Riders fetched successfully.",
    data: items,
    pagination,
  });
});

export const postAdminRider = asyncHandler(async (req, res) => {
  const rider = await createRiderAccount({
    body: req.body,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Rider account created successfully.",
    data: rider,
  });
});

export const putAdminRider = asyncHandler(async (req, res) => {
  const rider = await updateRiderProfile({
    riderId: req.params.id,
    body: req.body,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Rider profile updated successfully.",
    data: rider,
  });
});

export const patchAdminRiderStatus = asyncHandler(async (req, res) => {
  const rider = await toggleRiderStatus({
    riderId: req.params.id,
    isActive: req.body.isActive,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Rider status updated successfully.",
    data: rider,
  });
});

export const getAdminRiderDetail = asyncHandler(async (req, res) => {
  const data = await getRiderDetailAndHistory({ riderId: req.params.id });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Rider performance fetched successfully.",
    data,
  });
});

export const getAdminDeliveries = asyncHandler(async (req, res) => {
  const { items, pagination } = await listDeliveryAssignments({
    cityId: req.query.cityId,
    riderId: req.query.riderId,
    status: req.query.status,
    page: req.query.page,
    limit: req.query.limit,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Delivery assignments fetched successfully.",
    data: items,
    pagination,
  });
});

export const patchAssignDeliveryRider = asyncHandler(async (req, res) => {
  const order = await assignRiderToDelivery({
    orderId: req.params.orderId,
    riderId: req.body.riderId,
    note: req.body.note,
    admin: req.user,
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Rider assigned to delivery successfully.",
    data: order,
  });
});
