import mongoose from "mongoose";
import { ORDER_STATUSES } from "../constants/httpStatus.js";

const cartLineItemSchema = new mongoose.Schema(
  {
    productId: { type: String, default: "" },
    variationId: { type: String, default: "" },
    title: { type: String, default: "" },
    image: { type: String, default: "" },
    brandName: { type: String, default: "" },
    price: { type: Number, default: 0, min: 0 },
    quantity: { type: Number, default: 1, min: 1 },
    selectedVariation: {
      type: Map,
      of: String,
      default: {},
    },
  },
  { _id: false }
);

const orderTimelineSchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    note: { type: String, default: "" },
    timestamp: { type: Date, default: Date.now },
    actorRole: { type: String, default: "system" },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    cityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      default: null,
      index: true,
    },
    riderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    deliveryAssignedAt: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    deliveryNote: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "processing",
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    deliveryCharge: {
      type: Number,
      default: 0,
      min: 0,
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    commissionAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    netAmount: {
      type: Number,
      default: null,
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },
    settlementStatus: {
      type: String,
      enum: ["pending", "settled"],
      default: "pending",
    },
    rejectionReason: {
      type: String,
      default: "",
      trim: true,
    },
    timeline: {
      type: [orderTimelineSchema],
      default: [],
    },
    orderDate: {
      type: Date,
      default: Date.now,
    },
    deliveryDate: {
      type: Date,
      default: null,
    },
    paymentMethod: {
      type: String,
      required: true,
      trim: true,
    },
    address: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    items: {
      cartId: { type: String, default: "" },
      items: { type: [cartLineItemSchema], default: [] },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.userId = String(ret.userId);
        if (ret.vendorId) ret.vendorId = String(ret.vendorId);
        if (ret.cityId) ret.cityId = String(ret.cityId);
        delete ret.__v;
        return ret;
      },
    },
  }
);

orderSchema.index({ vendorId: 1, cityId: 1, orderDate: -1 });

const Order = mongoose.model("Order", orderSchema);

export default Order;
