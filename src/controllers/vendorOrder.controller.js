import Order from "../models/order.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import {
  buildOrderInvoice,
  formatVendorOrder,
  restoreOrderStockIfNeeded,
  validateOrderTransition,
} from "../services/vendorOrder.service.js";
import { createVendorNotification } from "../services/vendorNotification.service.js";

const buildStatusFilter = (statusParam) => {
  const status = String(statusParam || "all").toLowerCase();
  if (status === "all" || !status) return null;
  if (status === "new") return { $in: ["new", "pending"] };
  if (status === "out_for_delivery") {
    return { $in: ["out_for_delivery", "shipped"] };
  }
  return status;
};

// GET /api/vendor/orders
export const getVendorOrders = asyncHandler(async (req, res) => {
  const filter = {
    vendorId: req.vendor._id,
    cityId: req.cityId,
  };

  const statusClause = buildStatusFilter(req.query.status);
  if (statusClause) {
    filter.status = statusClause;
  }

  if (req.query.search && String(req.query.search).trim()) {
    const rawSearch = String(req.query.search).trim();
    const escaped = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [
      { "address.name": regex },
      { "items.items.title": regex },
      { paymentMethod: regex },
    ];
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate("userId", "firstName lastName email phoneNumber")
      .sort({ orderDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor orders fetched successfully.",
    data: orders.map(formatVendorOrder),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// GET /api/vendor/orders/:id
export const getVendorOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    _id: req.params.id,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  }).populate("userId", "firstName lastName email phoneNumber");

  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Order details fetched successfully.",
    data: formatVendorOrder(order),
  });
});

const applyVendorOrderTransition = async ({
  req,
  nextStatus,
  note = "",
  rejectionReason = "",
  requireRejectionReason = false,
}) => {
  const order = await Order.findOne({
    _id: req.params.id,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  }).populate("userId", "firstName lastName email phoneNumber");

  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  const validatedStatus = validateOrderTransition({
    currentStatus: order.status,
    nextStatus,
    rejectionReason,
    requireRejectionReason,
  });

  order.status = validatedStatus;
  if (validatedStatus === "delivered") {
    order.deliveryDate = new Date();
    if (order.paymentStatus === "pending") {
      order.paymentStatus = "paid";
    }
  }

  if (validatedStatus === "cancelled") {
    order.rejectionReason = String(rejectionReason || note || "").trim();
    if (order.paymentStatus === "paid") {
      order.paymentStatus = "refunded";
    }
  }

  if (validatedStatus === "returned" && order.paymentStatus === "paid") {
    order.paymentStatus = "refunded";
  }

  // Ensure server-side commission & net earnings are populated
  const commissionRate = Number(req.vendor.vendorProfile?.commissionRate ?? 10);
  if (!order.commissionAmount || order.commissionAmount <= 0) {
    order.commissionAmount =
      Math.round(((order.totalAmount * commissionRate) / 100) * 100) / 100;
  }
  if (order.netAmount === null || order.netAmount === undefined) {
    order.netAmount =
      Math.round((order.totalAmount - order.commissionAmount) * 100) / 100;
  }

  order.timeline.push({
    status: validatedStatus,
    note:
      String(note || rejectionReason || "").trim() ||
      `Status updated to ${validatedStatus}`,
    timestamp: new Date(),
    actorRole: "vendor",
  });

  await order.save();

  if (validatedStatus === "cancelled" || validatedStatus === "returned") {
    await restoreOrderStockIfNeeded({
      order,
      actorId: req.vendor._id,
      actorRole: "vendor",
      movementType:
        validatedStatus === "returned" ? "order_returned" : "order_cancelled",
      reason: order.rejectionReason || `Order ${validatedStatus}`,
    });
    await createVendorNotification({
      vendorId: req.vendor._id,
      cityId: req.cityId,
      type: "order_cancelled",
      title: validatedStatus === "returned" ? "Order Returned" : "Order Cancelled",
      message: `Order #${String(order._id).slice(-6).toUpperCase()} was marked ${validatedStatus}.`,
      referenceId: String(order._id),
    });
  } else if (validatedStatus === "delivered") {
    await createVendorNotification({
      vendorId: req.vendor._id,
      cityId: req.cityId,
      type: "payment_update",
      title: "Order Delivered & Earnings Credited",
      message: `Order #${String(order._id).slice(-6).toUpperCase()} delivered (Net ₹${order.netAmount}).`,
      referenceId: String(order._id),
    });
  }

  return formatVendorOrder(order);
};

// PATCH /api/vendor/orders/:id/accept
export const acceptVendorOrder = asyncHandler(async (req, res) => {
  const updated = await applyVendorOrderTransition({
    req,
    nextStatus: "accepted",
    note: req.body?.note || "Order accepted by vendor",
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Order accepted successfully.",
    data: updated,
  });
});

// PATCH /api/vendor/orders/:id/reject
export const rejectVendorOrder = asyncHandler(async (req, res) => {
  const updated = await applyVendorOrderTransition({
    req,
    nextStatus: "cancelled",
    rejectionReason: req.body.reason,
    note: req.body.reason,
    requireRejectionReason: true,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Order rejected successfully.",
    data: updated,
  });
});

// PATCH /api/vendor/orders/:id/status
export const updateVendorOrderStatus = asyncHandler(async (req, res) => {
  const updated = await applyVendorOrderTransition({
    req,
    nextStatus: req.body.status,
    note: req.body.note || "",
    rejectionReason: req.body.rejectionReason || "",
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Order status updated successfully.",
    data: updated,
  });
});

// GET /api/vendor/orders/:id/invoice
export const getVendorOrderInvoice = asyncHandler(async (req, res) => {
  const order = await Order.findOne({
    _id: req.params.id,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  }).populate("userId", "firstName lastName email phoneNumber");

  if (!order) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  }

  const invoice = buildOrderInvoice({ order, vendor: req.vendor });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Order invoice generated successfully.",
    data: invoice,
  });
});
