import Order from "../models/order.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import {
  recordOrderStockMovements,
  reserveAndDeductOrderStock,
  rollbackReservedStock,
} from "../services/inventory.service.js";
import { createVendorNotification } from "../services/vendorNotification.service.js";

// GET /api/orders
export const getUserOrders = asyncHandler(async (req, res) => {
  const filter =
    req.user.role === "admin" && req.query.all === "true"
      ? {}
      : { userId: req.user.id };

  const orders = await Order.find(filter).sort({ orderDate: -1 });
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Orders fetched successfully.",
    data: orders,
  });
});

// GET /api/orders/:id
export const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  if (
    order.userId.toString() !== req.user.id.toString() &&
    req.user.role !== "admin"
  ) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "You do not have access to this order."
    );
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Order fetched successfully.",
    data: order,
  });
});

// POST /api/orders
export const createOrder = asyncHandler(async (req, res) => {
  const {
    status = "processing",
    totalAmount,
    orderDate,
    deliveryDate = null,
    paymentMethod,
    address = null,
    items,
  } = req.body;

  const lineItems = Array.isArray(items?.items) ? items.items : [];
  const { deducted, inferredVendorId, inferredCityId } =
    await reserveAndDeductOrderStock({
      lineItems,
      actorId: req.user.id,
    });

  let order;
  try {
    order = await Order.create({
      userId: req.user.id,
      vendorId: inferredVendorId || null,
      cityId: inferredCityId || null,
      status,
      totalAmount: Number(totalAmount),
      orderDate: orderDate ? new Date(orderDate) : new Date(),
      deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
      paymentMethod: paymentMethod.trim(),
      address,
      items,
      timeline: [
        {
          status,
          note: "Order placed",
          timestamp: new Date(),
          actorRole: "user",
        },
      ],
    });
  } catch (err) {
    await rollbackReservedStock(deducted);
    throw err;
  }

  await recordOrderStockMovements({
    deducted,
    orderId: order._id,
    actorId: req.user.id,
    actorRole: "user",
  });

  if (inferredVendorId && inferredCityId) {
    await createVendorNotification({
      vendorId: inferredVendorId,
      cityId: inferredCityId,
      type: "new_order",
      title: "New Order Received",
      message: `Order #${String(order._id).slice(-6).toUpperCase()} for ₹${order.totalAmount} was placed.`,
      referenceId: String(order._id),
    });
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Order placed successfully.",
    data: order,
  });
});

// PATCH /api/orders/:id/status
export const updateOrderStatus = asyncHandler(async (req, res) => {
  const order = await Order.findByIdAndUpdate(
    req.params.id,
    {
      status: req.body.status,
      ...(req.body.deliveryDate
        ? { deliveryDate: new Date(req.body.deliveryDate) }
        : {}),
    },
    { new: true, runValidators: true }
  );

  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Order status updated successfully.",
    data: order,
  });
});
