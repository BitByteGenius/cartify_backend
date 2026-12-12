import mongoose from "mongoose";

const brandSubSchema = new mongoose.Schema(
  {
    Id: { type: String, default: "" },
    Name: { type: String, required: true, trim: true },
    Images: { type: String, default: "" },
    ProductCount: { type: Number, default: 0 },
    IsFeatured: { type: Boolean, default: false },
  },
  { _id: false }
);

const attributeSubSchema = new mongoose.Schema(
  {
    Name: { type: String, required: true, trim: true },
    Values: { type: [String], default: [] },
  },
  { _id: false }
);

const variationSubSchema = new mongoose.Schema(
  {
    Id: { type: String, required: true, trim: true },
    SKU: { type: String, default: "" },
    Image: { type: String, default: "" },
    Description: { type: String, default: "" },
    Price: { type: Number, required: true, min: 0 },
    SalePrice: { type: Number, default: 0, min: 0 },
    Stock: { type: Number, default: 0, min: 0 },
    AttributeValues: {
      type: Map,
      of: String,
      default: {},
    },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    SKU: { type: String, trim: true, default: "" },
    Title: { type: String, required: true, trim: true },
    Stock: { type: Number, required: true, min: 0, default: 0 },
    Price: { type: Number, required: true, min: 0 },
    SalePrice: { type: Number, default: 0, min: 0 },
    Thumbnail: { type: String, required: true, trim: true },
    Images: { type: [String], default: [] },
    IsFeatured: { type: Boolean, default: false },
    CategoryId: { type: String, default: "" },
    SubcategoryId: { type: String, default: "" },
    Brand: { type: brandSubSchema, default: null },
    Description: { type: String, default: "" },
    ProductType: {
      type: String,
      enum: ["single", "variable", "ProductType.single", "ProductType.variable"],
      default: "ProductType.single",
    },
    ProductAttributes: { type: [attributeSubSchema], default: [] },
    ProductVariations: { type: [variationSubSchema], default: [] },
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    cityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      default: null,
      index: true,
    },
    isActive: { type: Boolean, default: true },
    approvalStatus: {
      type: String,
      enum: ["approved", "pending", "rejected"],
      default: "approved",
      index: true,
    },
    rejectionReason: { type: String, trim: true, default: "" },
    unit: { type: String, trim: true, default: "piece" },
    lowStockThreshold: { type: Number, default: 10, min: 0 },
    discountConfig: {
      type: new mongoose.Schema(
        {
          discountType: {
            type: String,
            enum: ["percentage", "fixed"],
            default: "percentage",
          },
          discountValue: { type: Number, default: 0, min: 0 },
          startDate: { type: Date, default: null },
          endDate: { type: Date, default: null },
          isActive: { type: Boolean, default: false },
        },
        { _id: false }
      ),
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        if (ret.vendorId) ret.vendorId = String(ret.vendorId);
        if (ret.cityId) ret.cityId = String(ret.cityId);
        delete ret.__v;
        return ret;
      },
    },
  }
);

productSchema.index({ Title: "text", Description: "text" });
productSchema.index({ IsFeatured: 1 });
productSchema.index({ CategoryId: 1 });
productSchema.index({ vendorId: 1, cityId: 1 });

const Product = mongoose.model("Product", productSchema);

export default Product;
