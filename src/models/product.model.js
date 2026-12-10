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
    Brand: { type: brandSubSchema, default: null },
    Description: { type: String, default: "" },
    ProductType: {
      type: String,
      enum: ["single", "variable", "ProductType.single", "ProductType.variable"],
      default: "ProductType.single",
    },
    ProductAttributes: { type: [attributeSubSchema], default: [] },
    ProductVariations: { type: [variationSubSchema], default: [] },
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

productSchema.index({ Title: "text", Description: "text" });
productSchema.index({ IsFeatured: 1 });
productSchema.index({ CategoryId: 1 });

const Product = mongoose.model("Product", productSchema);

export default Product;
