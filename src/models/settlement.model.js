import mongoose from "mongoose";

const settlementSchema = new mongoose.Schema(
  {
    settlementNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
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
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "processing", "paid", "failed"],
      default: "paid",
    },
    paymentMethod: {
      type: String,
      default: "Bank Transfer",
      trim: true,
    },
    referenceId: {
      type: String,
      default: "",
      trim: true,
    },
    settlementDate: {
      type: Date,
      default: Date.now,
    },
    orderIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "Order",
      default: [],
    },
    notes: {
      type: String,
      default: "",
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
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

settlementSchema.index({ vendorId: 1, cityId: 1, settlementDate: -1 });

const Settlement = mongoose.model("Settlement", settlementSchema);

export default Settlement;
