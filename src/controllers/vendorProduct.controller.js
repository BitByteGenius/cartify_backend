import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Readable } from "stream";
import Product from "../models/product.model.js";
import cloudinary from "../config/cloudinary.js";
import env, { isCloudinaryConfigured } from "../config/env.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";

const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const slugifyBrandId = (name) =>
  String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "") || "brand";

export const normalizeVendorProductFields = (body = {}, vendor = null) => {
  const mapped = {};

  const assign = (target, keys, transform) => {
    for (const key of keys) {
      if (body[key] !== undefined) {
        mapped[target] = transform ? transform(body[key]) : body[key];
        break;
      }
    }
  };

  assign("SKU", ["SKU", "sku"], (v) => String(v).trim());
  assign("Title", ["Title", "title"], (v) => String(v).trim());
  assign("Stock", ["Stock", "stock"], (v) => Number(v));
  assign("Price", ["Price", "price", "mrp"], (v) => Number(v));
  assign("SalePrice", ["SalePrice", "salePrice", "sellingPrice"], (v) =>
    Number(v)
  );
  assign("Thumbnail", ["Thumbnail", "thumbnail"], (v) => String(v).trim());
  assign("Images", ["Images", "images"], (v) =>
    Array.isArray(v)
      ? v.map((item) => String(item).trim()).filter(Boolean)
      : []
  );
  assign("IsFeatured", ["IsFeatured", "isFeatured"], Boolean);
  assign("CategoryId", ["CategoryId", "categoryId"], (v) => String(v).trim());
  assign("SubcategoryId", ["SubcategoryId", "subcategoryId"], (v) =>
    String(v).trim()
  );
  assign("Description", ["Description", "description"], (v) =>
    String(v).trim()
  );
  assign("ProductType", ["ProductType", "productType"], (v) => {
    const raw = String(v).trim();
    if (raw === "variable" || raw === "ProductType.variable") {
      return "ProductType.variable";
    }
    return "ProductType.single";
  });
  assign("unit", ["unit", "Unit"], (v) => String(v).trim() || "piece");
  assign("isActive", ["isActive"], Boolean);
  assign("lowStockThreshold", ["lowStockThreshold"], (v) => Number(v));

  const rawBrand = body.Brand ?? body.brand;
  if (rawBrand !== undefined) {
    if (rawBrand && typeof rawBrand === "object") {
      const brandName = String(rawBrand.Name ?? rawBrand.name ?? "").trim();
      if (brandName) {
        mapped.Brand = {
          Id:
            String(rawBrand.Id ?? rawBrand.id ?? "").trim() ||
            slugifyBrandId(brandName),
          Name: brandName,
          Images: String(rawBrand.Images ?? rawBrand.image ?? "").trim(),
          ProductCount: Number(rawBrand.ProductCount ?? rawBrand.productsCount ?? 0),
          IsFeatured: Boolean(rawBrand.IsFeatured ?? rawBrand.isFeatured),
        };
      }
    } else if (rawBrand === null) {
      mapped.Brand = null;
    }
  }

  const rawAttrs = body.ProductAttributes ?? body.productAttributes;
  if (rawAttrs !== undefined && Array.isArray(rawAttrs)) {
    mapped.ProductAttributes = rawAttrs
      .map((attr) => {
        const name = String(attr?.Name ?? attr?.name ?? "").trim();
        const rawVals = attr?.Values ?? attr?.values ?? [];
        const values = Array.isArray(rawVals)
          ? rawVals.map((v) => String(v).trim()).filter(Boolean)
          : [];
        return { Name: name, Values: values };
      })
      .filter((attr) => attr.Name && attr.Values.length > 0);
  }

  const rawVars = body.ProductVariations ?? body.productVariations;
  if (rawVars !== undefined && Array.isArray(rawVars)) {
    mapped.ProductVariations = rawVars.map((variant, idx) => {
      const price = Number(variant?.Price ?? variant?.price ?? 0);
      const rawSale = Number(variant?.SalePrice ?? variant?.salePrice ?? 0);
      const salePrice = rawSale > 0 && rawSale < price ? rawSale : 0;
      const rawMap = variant?.AttributeValues ?? variant?.attributeValues ?? {};
      const attributeValues = {};
      if (rawMap && typeof rawMap === "object") {
        for (const [k, val] of Object.entries(rawMap)) {
          const cleanKey = String(k).trim();
          const cleanVal = String(val ?? "").trim();
          if (cleanKey && cleanVal) {
            attributeValues[cleanKey] = cleanVal;
          }
        }
      }
      return {
        Id:
          String(variant?.Id ?? variant?.id ?? "").trim() ||
          `var-${idx + 1}`,
        SKU: String(variant?.SKU ?? variant?.sku ?? "").trim(),
        Image: String(variant?.Image ?? variant?.image ?? "").trim(),
        Description: String(
          variant?.Description ?? variant?.description ?? ""
        ).trim(),
        Price: price,
        SalePrice: salePrice,
        Stock: Math.max(0, Math.trunc(Number(variant?.Stock ?? variant?.stock ?? 0))),
        AttributeValues: attributeValues,
      };
    });
  }

  if (
    mapped.ProductType === "ProductType.variable" &&
    Array.isArray(mapped.ProductVariations) &&
    mapped.ProductVariations.length > 0
  ) {
    mapped.Stock = mapped.ProductVariations.reduce(
      (sum, v) => sum + Number(v.Stock || 0),
      0
    );
    if (!mapped.Price || mapped.Price <= 0) {
      mapped.Price = Math.min(
        ...mapped.ProductVariations.map((v) => Number(v.Price || 0))
      );
    }
  }

  if (mapped.Images && mapped.Images.length > 0 && !mapped.Thumbnail) {
    mapped.Thumbnail = mapped.Images[0];
  } else if (mapped.Thumbnail && (!mapped.Images || mapped.Images.length === 0)) {
    mapped.Images = [mapped.Thumbnail];
  } else if (
    mapped.Thumbnail &&
    mapped.Images &&
    !mapped.Images.includes(mapped.Thumbnail)
  ) {
    mapped.Images = [mapped.Thumbnail, ...mapped.Images];
  }

  if (vendor && mapped.Brand === undefined) {
    const bizName =
      vendor.vendorProfile?.businessName?.trim() ||
      `${vendor.firstName} ${vendor.lastName}`.trim();
    if (bizName) {
      mapped.Brand = {
        Id: String(vendor._id),
        Name: bizName,
        Images: vendor.vendorProfile?.businessLogo || "",
        IsFeatured: false,
      };
    }
  }

  return mapped;
};

// GET /api/vendor/products
export const getVendorProducts = asyncHandler(async (req, res) => {
  const filter = {
    vendorId: req.vendor._id,
    cityId: req.cityId,
  };

  if (req.query.categoryId) {
    filter.CategoryId = String(req.query.categoryId).trim();
  }
  if (req.query.subcategoryId) {
    filter.SubcategoryId = String(req.query.subcategoryId).trim();
  }
  if (req.query.productType === "variable") {
    filter.ProductType = { $in: ["variable", "ProductType.variable"] };
  } else if (req.query.productType === "single") {
    filter.ProductType = { $in: ["single", "ProductType.single"] };
  }
  if (req.query.status === "active") {
    filter.isActive = { $ne: false };
  } else if (req.query.status === "inactive") {
    filter.isActive = false;
  }

  if (req.query.stock === "out_of_stock") {
    filter.Stock = { $lte: 0 };
  } else if (req.query.stock === "low_stock") {
    filter.$expr = {
      $and: [
        { $gt: ["$Stock", 0] },
        { $lte: ["$Stock", { $ifNull: ["$lowStockThreshold", 10] }] },
      ],
    };
  } else if (req.query.stock === "in_stock") {
    filter.Stock = { $gt: 0 };
  }

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [{ Title: regex }, { SKU: regex }, { Description: regex }];
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  let sortOption = { createdAt: -1 };
  switch (req.query.sort) {
    case "price_asc":
      sortOption = { Price: 1 };
      break;
    case "price_desc":
      sortOption = { Price: -1 };
      break;
    case "name":
      sortOption = { Title: 1 };
      break;
    case "stock_asc":
      sortOption = { Stock: 1 };
      break;
    case "stock_desc":
      sortOption = { Stock: -1 };
      break;
    default:
      sortOption = { createdAt: -1 };
  }

  const [products, total] = await Promise.all([
    Product.find(filter).sort(sortOption).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor products fetched successfully.",
    data: products,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// GET /api/vendor/products/:id
export const getVendorProductById = asyncHandler(async (req, res) => {
  const product = await Product.findOne({
    _id: req.params.id,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  });

  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product fetched successfully.",
    data: product,
  });
});

// POST /api/vendor/products
export const createVendorProduct = asyncHandler(async (req, res) => {
  const payload = normalizeVendorProductFields(req.body, req.vendor);

  if (
    payload.IsFeatured === true &&
    req.vendor.vendorProfile?.canFeatureProducts === false
  ) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Featured product permission is disabled for your account."
    );
  }

  if (
    payload.SalePrice !== undefined &&
    payload.Price !== undefined &&
    payload.SalePrice >= payload.Price
  ) {
    payload.SalePrice = 0;
  }

  // Derive vendorId and cityId strictly from authenticated vendor
  payload.vendorId = req.vendor._id;
  payload.cityId = req.cityId;

  const product = await Product.create(payload);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Product created successfully.",
    data: product,
  });
});

// PUT /api/vendor/products/:id
export const updateVendorProduct = asyncHandler(async (req, res) => {
  const existing = await Product.findOne({
    _id: req.params.id,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  });

  if (!existing) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  const updates = normalizeVendorProductFields(req.body);
  delete updates.vendorId;
  delete updates.cityId;

  if (
    updates.IsFeatured === true &&
    req.vendor.vendorProfile?.canFeatureProducts === false
  ) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Featured product permission is disabled for your account."
    );
  }

  const nextPrice =
    updates.Price !== undefined ? updates.Price : existing.Price;
  const nextSalePrice =
    updates.SalePrice !== undefined ? updates.SalePrice : existing.SalePrice;

  if (nextSalePrice > nextPrice) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Selling price cannot exceed MRP",
      "VALIDATION_ERROR"
    );
  }
  if (nextSalePrice > 0 && nextSalePrice === nextPrice) {
    updates.SalePrice = 0;
  }

  const updated = await Product.findOneAndUpdate(
    { _id: req.params.id, vendorId: req.vendor._id, cityId: req.cityId },
    updates,
    { new: true, runValidators: true }
  );

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product updated successfully.",
    data: updated,
  });
});

// PATCH /api/vendor/products/:id/status
export const toggleVendorProductStatus = asyncHandler(async (req, res) => {
  const product = await Product.findOneAndUpdate(
    { _id: req.params.id, vendorId: req.vendor._id, cityId: req.cityId },
    { isActive: Boolean(req.body.isActive) },
    { new: true, runValidators: true }
  );

  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: product.isActive
      ? "Product enabled successfully."
      : "Product disabled successfully.",
    data: product,
  });
});

// DELETE /api/vendor/products/:id
export const deleteVendorProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOneAndDelete({
    _id: req.params.id,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  });

  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product deleted successfully.",
  });
});

// POST /api/vendor/products/upload-images
export const uploadVendorProductImages = asyncHandler(async (req, res) => {
  const files = req.files || [];
  if (!Array.isArray(files) || files.length === 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Please select at least one image to upload."
    );
  }

  const urls = [];
  if (isCloudinaryConfigured()) {
    for (const file of files) {
      const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: `Cartify/Vendors/${req.cityId}/Products`,
            resource_type: "image",
          },
          (error, uploadResult) => {
            if (error) return reject(error);
            return resolve(uploadResult);
          }
        );
        Readable.from(file.buffer).pipe(stream);
      });
      urls.push(result.secure_url);
    }
  } else {
    const uploadDir = path.resolve("uploads", "products");
    await fs.mkdir(uploadDir, { recursive: true });
    const base = process.env.BASE_URL
      ? env.baseUrl.replace(/\/$/, "")
      : `${req.protocol}://${req.get("host")}`;
    for (const file of files) {
      const ext = MIME_TO_EXT[file.mimetype] || ".jpg";
      const fileName = `${crypto.randomUUID()}${ext}`;
      await fs.writeFile(path.join(uploadDir, fileName), file.buffer);
      urls.push(`${base}/uploads/products/${fileName}`);
    }
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Product images uploaded successfully.",
    data: { urls },
  });
});
