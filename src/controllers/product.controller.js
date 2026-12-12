import mongoose from "mongoose";
import Product from "../models/product.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";

const normalizeProductPayload = (body = {}) => {
  const mapped = {};
  const fieldMap = [
    ["SKU", ["SKU", "sku"]],
    ["Title", ["Title", "title"]],
    ["Stock", ["Stock", "stock"]],
    ["Price", ["Price", "price"]],
    ["SalePrice", ["SalePrice", "salePrice"]],
    ["Thumbnail", ["Thumbnail", "thumbnail"]],
    ["Images", ["Images", "images"]],
    ["IsFeatured", ["IsFeatured", "isFeatured"]],
    ["CategoryId", ["CategoryId", "categoryId"]],
    ["Brand", ["Brand", "brand"]],
    ["Description", ["Description", "description"]],
    ["ProductType", ["ProductType", "productType"]],
    ["ProductAttributes", ["ProductAttributes", "productAttributes"]],
    ["ProductVariations", ["ProductVariations", "productVariations"]],
  ];

  for (const [targetKey, aliases] of fieldMap) {
    for (const alias of aliases) {
      if (body[alias] !== undefined) {
        mapped[targetKey] = body[alias];
        break;
      }
    }
  }
  return mapped;
};

export const buildPublicProductFilter = (query = {}) => {
  const filter = {
    isActive: { $ne: false },
    approvalStatus: { $nin: ["pending", "rejected"] },
  };
  const andConditions = [];

  if (query.cityId && mongoose.Types.ObjectId.isValid(String(query.cityId))) {
    filter.cityId = String(query.cityId).trim();
  }
  if (query.featured !== undefined) {
    filter.IsFeatured = query.featured === "true" || query.featured === true;
  }
  if (query.categoryId) {
    const catId = String(query.categoryId).trim();
    andConditions.push({
      $or: [{ CategoryId: catId }, { SubcategoryId: catId }],
    });
  }
  if (query.brandId) {
    filter["Brand.Id"] = query.brandId;
  }
  if (query.onSale === "true" || query.onSale === true) {
    filter.SalePrice = { $gt: 0 };
  }
  if (query.search) {
    const regex = new RegExp(String(query.search).trim(), "i");
    andConditions.push({
      $or: [{ Title: regex }, { Description: regex }, { "Brand.Name": regex }],
    });
  }
  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }
  return filter;
};

// GET /api/products
export const getProducts = asyncHandler(async (req, res) => {
  const filter = buildPublicProductFilter(req.query);

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  let sortOption = { createdAt: -1 };
  if (req.query.sort === "price_asc") sortOption = { Price: 1 };
  else if (req.query.sort === "price_desc") sortOption = { Price: -1 };
  else if (req.query.sort === "name") sortOption = { Title: 1 };
  else if (req.query.sort === "sale") sortOption = { SalePrice: -1 };
  else if (req.query.sort === "popular") sortOption = { IsFeatured: -1, Stock: -1 };

  const [products, total] = await Promise.all([
    Product.find(filter).sort(sortOption).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Products fetched successfully.",
    data: products,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// GET /api/products/brands & /api/brands
export const getBrands = asyncHandler(async (_req, res) => {
  const brands = await Product.aggregate([
    {
      $match: {
        isActive: { $ne: false },
        "Brand.Name": { $exists: true, $ne: "" },
      },
    },
    {
      $group: {
        _id: { $ifNull: ["$Brand.Id", "$Brand.Name"] },
        Id: { $first: "$Brand.Id" },
        Name: { $first: "$Brand.Name" },
        Images: { $first: "$Brand.Images" },
        IsFeatured: { $first: "$Brand.IsFeatured" },
        ProductCount: { $sum: 1 },
      },
    },
    { $sort: { IsFeatured: -1, Name: 1 } },
    { $project: { _id: 0 } },
  ]);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Brands fetched successfully.",
    data: brands,
  });
});

// GET /api/products/:id
export const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product fetched successfully.",
    data: product,
  });
});

// POST /api/products
export const createProduct = asyncHandler(async (req, res) => {
  const payload = normalizeProductPayload(req.body);
  const product = await Product.create(payload);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Product created successfully.",
    data: product,
  });
});

// PUT /api/products/:id
export const updateProduct = asyncHandler(async (req, res) => {
  const updates = normalizeProductPayload(req.body);
  const product = await Product.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  });

  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product updated successfully.",
    data: product,
  });
});

// DELETE /api/products/:id
export const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findByIdAndDelete(req.params.id);
  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product deleted successfully.",
  });
});
