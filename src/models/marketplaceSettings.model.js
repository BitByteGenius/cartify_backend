import mongoose from "mongoose";

const marketplaceSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: "default",
      unique: true,
      immutable: true,
    },
    marketplaceName: {
      type: String,
      default: () => process.env.MARKETPLACE_NAME || "OjiKart",
      trim: true,
    },
    logoUrl: {
      type: String,
      default: "",
      trim: true,
    },
    contactEmail: {
      type: String,
      default: () => process.env.SUPPORT_EMAIL || "",
      trim: true,
    },
    supportPhone: {
      type: String,
      default: () => process.env.SUPPORT_PHONE || "",
      trim: true,
    },
    currency: {
      type: String,
      default: "INR",
      trim: true,
      uppercase: true,
    },
    currencySymbol: {
      type: String,
      default: "₹",
      trim: true,
    },
    globalCommission: {
      commissionType: {
        type: String,
        enum: ["percentage", "fixed"],
        default: "percentage",
      },
      commissionValue: {
        type: Number,
        default: 10,
        min: 0,
      },
    },
    taxRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    deliveryCharge: {
      type: Number,
      default: 0,
      min: 0,
    },
    freeDeliveryThreshold: {
      type: Number,
      default: 0,
      min: 0,
    },
    minOrderAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    paymentGateway: {
      razorpayEnabled: { type: Boolean, default: false },
      codEnabled: { type: Boolean, default: true },
      upiEnabled: { type: Boolean, default: true },
      mode: {
        type: String,
        enum: ["sandbox", "live"],
        default: "sandbox",
      },
    },
    notificationConfig: {
      fcmEnabled: { type: Boolean, default: false },
      emailAlerts: { type: Boolean, default: true },
      smsAlerts: { type: Boolean, default: false },
    },
    maintenanceMode: {
      enabled: { type: Boolean, default: false },
      message: {
        type: String,
        default: "Marketplace is temporarily undergoing scheduled maintenance.",
        trim: true,
      },
    },
    appVersion: {
      customerMinVersion: { type: String, default: "1.0.0", trim: true },
      vendorMinVersion: { type: String, default: "1.0.0", trim: true },
      forceUpdate: { type: Boolean, default: false },
    },
    updatedBy: {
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
        delete ret.__v;
        return ret;
      },
    },
  }
);

const MarketplaceSettings = mongoose.model(
  "MarketplaceSettings",
  marketplaceSettingsSchema
);

export const getOrCreateMarketplaceSettings = async () => {
  let settings = await MarketplaceSettings.findOne({ key: "default" });
  if (!settings) {
    settings = await MarketplaceSettings.create({ key: "default" });
  }
  return settings;
};

export default MarketplaceSettings;
