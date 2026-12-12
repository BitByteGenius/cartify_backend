import mongoose from "mongoose";

const couponSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      default: "",
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    discountType: {
      type: String,
      enum: ["percentage", "fixed"],
      default: "fixed",
    },
    discountValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Legacy compatibility field synced with discountValue for fixed offers
    discountAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    minAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxDiscountAmount: {
      type: Number,
      default: null,
      min: 0,
    },
    usageLimit: {
      type: Number,
      default: null,
      min: 0,
    },
    perCustomerLimit: {
      type: Number,
      default: 1,
      min: 1,
    },
    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalDiscountGiven: {
      type: Number,
      default: 0,
      min: 0,
    },
    revenueGenerated: {
      type: Number,
      default: 0,
      min: 0,
    },
    scope: {
      type: String,
      enum: ["global", "city", "category", "product"],
      default: "global",
    },
    cityIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "City",
      default: [],
    },
    categoryIds: {
      type: [String],
      default: [],
    },
    productIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "Product",
      default: [],
    },
    startDate: {
      type: Date,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    expiryDate: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        if (Array.isArray(ret.cityIds)) {
          ret.cityIds = ret.cityIds.map((c) => String(c._id || c));
        }
        if (Array.isArray(ret.productIds)) {
          ret.productIds = ret.productIds.map((p) => String(p._id || p));
        }
        delete ret.__v;
        return ret;
      },
    },
  }
);

const Coupon = mongoose.model("Coupon", couponSchema);

export default Coupon;
