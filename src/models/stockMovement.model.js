import mongoose from "mongoose";

export const STOCK_MOVEMENT_TYPES = [
  "restock",
  "manual_set",
  "adjustment",
  "damaged",
  "expired",
  "order_placed",
  "order_cancelled",
  "order_returned",
];

const stockMovementSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
      index: true,
    },
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    cityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      required: true,
      index: true,
    },
    productTitle: { type: String, default: "", trim: true },
    sku: { type: String, default: "", trim: true },
    type: {
      type: String,
      enum: STOCK_MOVEMENT_TYPES,
      required: true,
    },
    quantityChange: { type: Number, required: true },
    previousStock: { type: Number, required: true, min: 0 },
    newStock: { type: Number, required: true, min: 0 },
    reason: { type: String, default: "", trim: true },
    note: { type: String, default: "", trim: true },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    actorRole: { type: String, default: "vendor" },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.productId = String(ret.productId);
        ret.vendorId = String(ret.vendorId);
        ret.cityId = String(ret.cityId);
        if (ret.orderId) ret.orderId = String(ret.orderId);
        if (ret.actorId) ret.actorId = String(ret.actorId);
        delete ret.__v;
        return ret;
      },
    },
  }
);

stockMovementSchema.index({ vendorId: 1, cityId: 1, createdAt: -1 });
stockMovementSchema.index({ productId: 1, createdAt: -1 });

const StockMovement = mongoose.model("StockMovement", stockMovementSchema);

export default StockMovement;
