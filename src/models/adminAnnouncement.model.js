import mongoose from "mongoose";

export const ADMIN_NOTIFICATION_TYPES = [
  "global_announcement",
  "city_notification",
  "vendor_notification",
  "customer_notification",
  "promotional",
  "order_related",
];

export const TARGET_AUDIENCES = ["all", "vendors", "customers", "riders"];

const adminAnnouncementSchema = new mongoose.Schema(
  {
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
    notificationType: {
      type: String,
      enum: ADMIN_NOTIFICATION_TYPES,
      default: "global_announcement",
    },
    targetAudience: {
      type: String,
      enum: TARGET_AUDIENCES,
      default: "all",
    },
    cityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ["draft", "scheduled", "sent", "failed"],
      default: "sent",
    },
    scheduledFor: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    recipientCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    deliveredCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    deliveryChannel: {
      type: String,
      enum: ["in_app", "fcm_and_in_app"],
      default: "in_app",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.cityId = ret.cityId ? String(ret.cityId._id || ret.cityId) : null;
        delete ret.__v;
        return ret;
      },
    },
  }
);

adminAnnouncementSchema.index({ createdAt: -1, status: 1 });

const AdminAnnouncement = mongoose.model(
  "AdminAnnouncement",
  adminAnnouncementSchema
);

export default AdminAnnouncement;
