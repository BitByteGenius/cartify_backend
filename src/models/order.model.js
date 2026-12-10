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

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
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
        delete ret.__v;
        return ret;
      },
    },
  }
);

const Order = mongoose.model("Order", orderSchema);

export default Order;
