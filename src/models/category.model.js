import mongoose from "mongoose";

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    parentId: {
      type: String,
      default: null,
      trim: true,
    },
    image: {
      type: String,
      required: true,
      trim: true,
    },
    icon: {
      type: String,
      default: "",
      trim: true,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    visibility: {
      type: String,
      enum: ["all", "selected_cities"],
      default: "all",
    },
    cityIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "City",
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isFeatured: {
      type: Boolean,
      default: false,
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

const Category = mongoose.model("Category", categorySchema);

export default Category;
