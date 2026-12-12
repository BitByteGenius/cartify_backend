import mongoose from "mongoose";

const bannerSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      default: "",
      trim: true,
    },
    subtitle: {
      type: String,
      default: "",
      trim: true,
    },
    imageUrl: {
      type: String,
      required: true,
      trim: true,
    },
    mobileImageUrl: {
      type: String,
      default: "",
      trim: true,
    },
    targetScreen: {
      type: String,
      default: "/store",
      trim: true,
    },
    redirectType: {
      type: String,
      enum: ["screen", "url", "product", "category"],
      default: "screen",
    },
    redirectValue: {
      type: String,
      default: "",
      trim: true,
    },
    isGlobal: {
      type: Boolean,
      default: true,
    },
    cityIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "City",
      default: [],
    },
    startDate: {
      type: Date,
      default: null,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    priority: {
      type: Number,
      default: 0,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    active: {
      type: Boolean,
      default: true,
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
        delete ret.__v;
        return ret;
      },
    },
  }
);

bannerSchema.index({ active: 1, priority: -1, displayOrder: 1 });

const Banner = mongoose.model("Banner", bannerSchema);

export default Banner;
