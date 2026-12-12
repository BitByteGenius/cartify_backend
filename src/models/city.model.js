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
    pinCodes: {
      type: [String],
      default: [],
    },
    launchDate: {
      type: Date,
      default: Date.now,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    commissionOverride: {
      type: new mongoose.Schema(
        {
          enabled: { type: Boolean, default: false },
          commissionType: {
            type: String,
            enum: ["percentage", "fixed"],
            default: "percentage",
          },
          commissionValue: { type: Number, default: 10, min: 0 },
        },
        { _id: false }
      ),
      default: null,
    },
    // Optional legacy reference; multiple vendors per city are queried via User.assignedCity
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

citySchema.index({ isActive: 1, name: 1 });

const City = mongoose.model("City", citySchema);

export default City;
