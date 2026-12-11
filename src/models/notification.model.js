import mongoose from "mongoose";

export const NOTIFICATION_TYPES = [
  "new_order",
  "order_cancelled",
  "low_stock",
  "out_of_stock",
  "payment_update",
  "settlement_update",
  "admin_announcement",
];

const notificationSchema = new mongoose.Schema(
  {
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
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    referenceId: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.vendorId = String(ret.vendorId);
        ret.cityId = String(ret.cityId);
        delete ret.__v;
        return ret;
      },
    },
  }
);

notificationSchema.index({ vendorId: 1, cityId: 1, createdAt: -1 });

const Notification = mongoose.model("Notification", notificationSchema);

export default Notification;
