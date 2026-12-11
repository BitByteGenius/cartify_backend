import mongoose from "mongoose";

const citySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    state: {
      type: String,
      default: "",
      trim: true,
    },
    country: {
      type: String,
      default: "India",
      trim: true,
    },
    code: {
      type: String,
      default: "",
      uppercase: true,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    // Enforces single-vendor-per-city assignment controlled by Super Admin
    vendorId: {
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
        if (ret.vendorId) {
          ret.vendorId = String(ret.vendorId);
        }
        delete ret.__v;
        return ret;
      },
    },
  }
);

citySchema.index(
  { vendorId: 1 },
  {
    unique: true,
    partialFilterExpression: { vendorId: { $type: "objectId" } },
  }
);

const City = mongoose.model("City", citySchema);

export default City;
