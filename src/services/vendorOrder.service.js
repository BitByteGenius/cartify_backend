import mongoose from "mongoose";
import Product from "../models/product.model.js";
import StockMovement from "../models/stockMovement.model.js";
import { HTTP_STATUS, ORDER_STATUSES } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";

export const ALLOWED_ORDER_TRANSITIONS = {
  new: ["accepted", "processing", "cancelled"],
  pending: ["accepted", "processing", "cancelled"],
  accepted: ["processing", "ready_for_dispatch", "cancelled"],
  processing: ["ready_for_dispatch", "out_for_delivery", "shipped", "cancelled"],
  ready_for_dispatch: ["out_for_delivery", "shipped", "cancelled"],
  shipped: ["delivered", "cancelled"],
  out_for_delivery: ["delivered", "cancelled"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

export const validateOrderTransition = ({
  currentStatus,
  nextStatus,
  rejectionReason = "",
  requireRejectionReason = false,
}) => {
  const current = String(currentStatus || "new").toLowerCase();
  const next = String(nextStatus || "").toLowerCase();

  if (!ORDER_STATUSES.includes(next)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Invalid order status '${nextStatus}'.`
    );
  }

  if (current === next) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Order is already in '${next}' status.`
    );
  }

  const allowed = ALLOWED_ORDER_TRANSITIONS[current] || [];
  if (!allowed.includes(next)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Cannot transition order from '${current}' to '${next}'.`
    );
  }

  if (
    requireRejectionReason &&
    next === "cancelled" &&
    String(rejectionReason).trim().length < 3
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Rejection reason is required (at least 3 characters)."
    );
  }

  return next;
};

export const restoreOrderStockIfNeeded = async ({
  order,
  actorId,
  actorRole = "vendor",
  movementType = "order_cancelled",
  reason = "Order cancelled",
}) => {
  const lineItems = Array.isArray(order?.items?.items) ? order.items.items : [];
  if (lineItems.length === 0) return;

  const existingRestore = await StockMovement.findOne({
    orderId: order._id,
    type: { $in: ["order_cancelled", "order_returned"] },
  }).lean();

  if (existingRestore) return;

  const movements = [];
  for (const item of lineItems) {
    const rawId = String(item?.productId || "").trim();
    const variationId = String(item?.variationId || "").trim();
    const qty = Number(item?.quantity || 0);
    if (!rawId || !mongoose.Types.ObjectId.isValid(rawId) || qty <= 0) {
      continue;
    }

    let updated = null;
    if (variationId) {
      updated = await Product.findOneAndUpdate(
        {
          _id: rawId,
          vendorId: order.vendorId,
          cityId: order.cityId,
          "ProductVariations.Id": variationId,
        },
        {
          $inc: {
            Stock: qty,
            "ProductVariations.$.Stock": qty,
          },
        },
        { new: true }
      );
    }

    if (!updated) {
      updated = await Product.findOneAndUpdate(
        { _id: rawId, vendorId: order.vendorId, cityId: order.cityId },
        { $inc: { Stock: qty } },
        { new: true }
      );
    }

    if (!updated) continue;

    movements.push({
      productId: updated._id,
      vendorId: order.vendorId,
      cityId: order.cityId,
      productTitle: updated.Title,
      sku: updated.SKU || "",
      type: movementType,
      quantityChange: qty,
      previousStock: updated.Stock - qty,
      newStock: updated.Stock,
      reason,
      orderId: order._id,
      actorId,
      actorRole,
    });
  }

  if (movements.length > 0) {
    await StockMovement.insertMany(movements);
  }
};

export const formatVendorOrder = (orderDoc) => {
  const raw =
    typeof orderDoc?.toJSON === "function" ? orderDoc.toJSON() : { ...orderDoc };

  const userObj =
    orderDoc?.userId && typeof orderDoc.userId === "object" && orderDoc.userId.email
      ? orderDoc.userId
      : null;

  const customerName = userObj
    ? `${userObj.firstName || ""} ${userObj.lastName || ""}`.trim()
    : String(raw.address?.name || "Customer").trim();

  return {
    ...raw,
    id: String(raw.id || raw._id),
    userId: userObj ? String(userObj._id) : String(raw.userId || ""),
    customer: {
      id: userObj ? String(userObj._id) : String(raw.userId || ""),
      name: customerName || "Customer",
      email: userObj?.email || "",
      phone: userObj?.phoneNumber || String(raw.address?.phoneNumber || ""),
    },
    allowedNextStatuses:
      ALLOWED_ORDER_TRANSITIONS[String(raw.status || "new").toLowerCase()] || [],
  };
};

export const buildOrderInvoice = ({ order, vendor }) => {
  const formatted = formatVendorOrder(order);
  const lineItems = Array.isArray(order?.items?.items) ? order.items.items : [];
  const computedSubtotal = lineItems.reduce(
    (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1),
    0
  );

  const subtotal =
    computedSubtotal > 0
      ? computedSubtotal
      : Number(order.totalAmount || 0) +
        Number(order.discountAmount || 0) -
        Number(order.deliveryCharge || 0);

  return {
    invoiceNumber: `INV-${String(order._id).slice(-8).toUpperCase()}`,
    orderId: String(order._id),
    issuedAt: new Date().toISOString(),
    orderDate: order.orderDate,
    status: order.status,
    vendor: {
      businessName:
        vendor.vendorProfile?.businessName ||
        `${vendor.firstName} ${vendor.lastName}`.trim(),
      address: vendor.vendorProfile?.businessAddress || "",
      email: vendor.email,
      phone: vendor.phoneNumber || "",
      city: vendor.assignedCity?.name || "",
    },
    customer: formatted.customer,
    deliveryAddress: order.address || null,
    items: lineItems.map((item) => ({
      productId: item.productId || "",
      title: item.title || "Item",
      quantity: Number(item.quantity || 1),
      unitPrice: Number(item.price || 0),
      lineTotal: Number(item.price || 0) * Number(item.quantity || 1),
    })),
    subtotal: Math.round(subtotal * 100) / 100,
    discountAmount: Number(order.discountAmount || 0),
    deliveryCharge: Number(order.deliveryCharge || 0),
    totalAmount: Number(order.totalAmount || 0),
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus || "pending",
  };
};
