import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Readable } from "stream";
import Product from "../models/product.model.js";
import User from "../models/user.model.js";
import cloudinary from "../config/cloudinary.js";
import env, { isCloudinaryConfigured } from "../config/env.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { recordAuditLog } from "../services/audit.service.js";
import { normalizeVendorProductFields } from "./vendorProduct.controller.js";

const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const getScopedCityIdsForAdmin = (adminUser) => {
  const adminRole = adminUser?.adminProfile?.adminRole || "super_admin";
  if (adminRole === "super_admin") return null;
  const assigned = Array.isArray(adminUser?.adminProfile?.assignedCityIds)
    ? adminUser.adminProfile.assignedCityIds.map(String)
    : [];
  return assigned.length > 0 ? assigned : null;
};

const assertCityAccess = (adminUser, cityId) => {
  const scoped = getScopedCityIdsForAdmin(adminUser);
  if (scoped && cityId && !scoped.includes(String(cityId))) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "You do not have access to products in this city."
    );
  }
};

const formatAdminProduct = (doc) => {
  const raw = typeof doc?.toJSON === "function" ? doc.toJSON() : { ...doc };
  const cityObj =
    doc?.cityId && typeof doc.cityId === "object" && doc.cityId.name
      ? {
          id: String(doc.cityId._id),
          name: doc.cityId.name,
          code: doc.cityId.code || "",
        }
      : null;
  const vendorObj =
    doc?.vendorId && typeof doc.vendorId === "object" && doc.vendorId.email
      ? {
          id: String(doc.vendorId._id),
          name: `${doc.vendorId.firstName || ""} ${doc.vendorId.lastName || ""}`.trim(),
          businessName: doc.vendorId.vendorProfile?.businessName || "",
          email: doc.vendorId.email,
        }
      : null;

  return {
    ...raw,
    id: String(raw.id || raw._id),
    cityId: cityObj ? cityObj.id : raw.cityId ? String(raw.cityId) : null,
    vendorId: vendorObj
      ? vendorObj.id
      : raw.vendorId
      ? String(raw.vendorId)
      : null,
    city: cityObj,
    vendor: vendorObj,
  };
};

// GET /api/admin/products
export const getAdminProducts = asyncHandler(async (req, res) => {
  const filter = {};
  const scopedIds = getScopedCityIdsForAdmin(req.user);

  if (req.query.cityId && String(req.query.cityId).trim()) {
    assertCityAccess(req.user, req.query.cityId);
    filter.cityId = String(req.query.cityId).trim();
  } else if (scopedIds) {
    filter.cityId = { $in: scopedIds };
  }

  if (req.query.vendorId && String(req.query.vendorId).trim()) {
    filter.vendorId = String(req.query.vendorId).trim();
  }

  if (req.query.categoryId && String(req.query.categoryId).trim()) {
    const cid = String(req.query.categoryId).trim();
    filter.$or = [{ CategoryId: cid }, { SubcategoryId: cid }];
  }

  if (req.query.status === "active") filter.isActive = true;
  else if (req.query.status === "inactive") filter.isActive = false;

  if (
    req.query.approvalStatus &&
    ["approved", "pending", "rejected"].includes(String(req.query.approvalStatus))
  ) {
    filter.approvalStatus = String(req.query.approvalStatus);
  }

  if (req.query.availability === "out_of_stock") {
    filter.Stock = { $lte: 0 };
  } else if (req.query.availability === "in_stock") {
    filter.Stock = { $gt: 0 };
  } else if (req.query.availability === "low_stock") {
    filter.$expr = {
      $and: [
        { $gt: ["$Stock", 0] },
        { $lte: ["$Stock", { $ifNull: ["$lowStockThreshold", 10] }] },
      ],
    };
  }

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    const searchClause = {
      $or: [{ Title: regex }, { SKU: regex }, { Description: regex }],
    };
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, searchClause];
      delete filter.$or;
    } else {
      Object.assign(filter, searchClause);
    }
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate("cityId", "name code")
      .populate("vendorId", "firstName lastName email vendorProfile.businessName")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Product.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Products fetched successfully.",
    data: products.map(formatAdminProduct),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// POST /api/admin/products
export const createAdminProduct = asyncHandler(async (req, res) => {
  const vendor = await User.findOne({ _id: req.body.vendorId, role: "vendor" });
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Selected vendor not found.");
  }
  if (!vendor.assignedCity) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Selected vendor must be assigned to a city before creating products."
    );
  }
  assertCityAccess(req.user, vendor.assignedCity);

  const payload = normalizeVendorProductFields(req.body, vendor);
  if (
    payload.SalePrice !== undefined &&
    payload.Price !== undefined &&
    payload.SalePrice >= payload.Price
  ) {
    payload.SalePrice = 0;
  }

  payload.vendorId = vendor._id;
  payload.cityId = vendor.assignedCity;
  payload.approvalStatus = req.body.approvalStatus || "approved";

  const product = await Product.create(payload);
  await product.populate("cityId", "name code");
  await product.populate("vendorId", "firstName lastName email vendorProfile.businessName");

  await recordAuditLog({
    req,
    action: "PRODUCT_CREATED",
    entityType: "product",
    entityId: product._id,
    updatedValue: {
      Title: product.Title,
      vendorId: String(vendor._id),
      cityId: String(vendor.assignedCity),
    },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Product created successfully.",
    data: formatAdminProduct(product),
  });
});

// PUT /api/admin/products/:id
export const updateAdminProduct = asyncHandler(async (req, res) => {
  const existing = await Product.findById(req.params.id);
  if (!existing) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }
  assertCityAccess(req.user, existing.cityId);

  const previous = existing.toJSON();
  const updates = normalizeVendorProductFields(req.body);

  // Preserve or validate vendor-city integrity
  if (req.body.vendorId && String(req.body.vendorId) !== String(existing.vendorId)) {
    const vendor = await User.findOne({ _id: req.body.vendorId, role: "vendor" });
    if (!vendor || !vendor.assignedCity) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Selected vendor must exist and have an assigned city."
      );
    }
    assertCityAccess(req.user, vendor.assignedCity);
    updates.vendorId = vendor._id;
    updates.cityId = vendor.assignedCity;
  }

  const nextPrice = updates.Price !== undefined ? updates.Price : existing.Price;
  const nextSale =
    updates.SalePrice !== undefined ? updates.SalePrice : existing.SalePrice;
  if (nextSale > nextPrice) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Selling price cannot exceed MRP."
    );
  }
  if (nextSale > 0 && nextSale === nextPrice) {
    updates.SalePrice = 0;
  }

  if (req.body.approvalStatus !== undefined) {
    updates.approvalStatus = req.body.approvalStatus;
  }

  const updated = await Product.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  })
    .populate("cityId", "name code")
    .populate("vendorId", "firstName lastName email vendorProfile.businessName");

  await recordAuditLog({
    req,
    action: "PRODUCT_UPDATED",
    entityType: "product",
    entityId: updated._id,
    previousValue: { Title: previous.Title, Price: previous.Price, isActive: previous.isActive },
    updatedValue: { Title: updated.Title, Price: updated.Price, isActive: updated.isActive },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product updated successfully.",
    data: formatAdminProduct(updated),
  });
});

// PATCH /api/admin/products/:id/approval
export const updateAdminProductApproval = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }
  assertCityAccess(req.user, product.cityId);

  const previousStatus = product.approvalStatus;
  product.approvalStatus = req.body.approvalStatus;
  product.rejectionReason =
    req.body.approvalStatus === "rejected"
      ? String(req.body.rejectionReason || "").trim()
      : "";
  if (req.body.approvalStatus === "rejected") {
    product.isActive = false;
  } else if (req.body.approvalStatus === "approved" && req.body.activate !== false) {
    product.isActive = true;
  }
  await product.save();
  await product.populate("cityId", "name code");
  await product.populate("vendorId", "firstName lastName email vendorProfile.businessName");

  await recordAuditLog({
    req,
    action: "PRODUCT_APPROVAL_UPDATED",
    entityType: "product",
    entityId: product._id,
    previousValue: { approvalStatus: previousStatus },
    updatedValue: {
      approvalStatus: product.approvalStatus,
      rejectionReason: product.rejectionReason,
    },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: `Product marked as ${product.approvalStatus}.`,
    data: formatAdminProduct(product),
  });
});

// PATCH /api/admin/products/:id/status
export const toggleAdminProductStatus = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }
  assertCityAccess(req.user, product.cityId);

  const prev = product.isActive;
  product.isActive = Boolean(req.body.isActive);
  await product.save();
  await product.populate("cityId", "name code");
  await product.populate("vendorId", "firstName lastName email vendorProfile.businessName");

  await recordAuditLog({
    req,
    action: "PRODUCT_STATUS_UPDATED",
    entityType: "product",
    entityId: product._id,
    previousValue: { isActive: prev },
    updatedValue: { isActive: product.isActive },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: product.isActive ? "Product activated." : "Product deactivated.",
    data: formatAdminProduct(product),
  });
});

// PATCH /api/admin/products/:id/featured
export const toggleAdminProductFeatured = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }
  assertCityAccess(req.user, product.cityId);

  product.IsFeatured = Boolean(req.body.isFeatured);
  await product.save();
  await product.populate("cityId", "name code");
  await product.populate("vendorId", "firstName lastName email vendorProfile.businessName");

  await recordAuditLog({
    req,
    action: "PRODUCT_FEATURED_UPDATED",
    entityType: "product",
    entityId: product._id,
    updatedValue: { IsFeatured: product.IsFeatured },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: product.IsFeatured
      ? "Product featured."
      : "Product removed from featured.",
    data: formatAdminProduct(product),
  });
});

// DELETE /api/admin/products/:id
export const deleteAdminProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }
  assertCityAccess(req.user, product.cityId);

  await Product.findByIdAndDelete(product._id);

  await recordAuditLog({
    req,
    action: "PRODUCT_DELETED",
    entityType: "product",
    entityId: product._id,
    previousValue: { Title: product.Title, SKU: product.SKU },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product deleted successfully.",
  });
});

// POST /api/admin/products/upload-images
export const uploadAdminImages = asyncHandler(async (req, res) => {
  const files = req.files || [];
  if (!Array.isArray(files) || files.length === 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Please select an image to upload.");
  }

  const urls = [];
  if (isCloudinaryConfigured()) {
    for (const file of files) {
      const result = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          { folder: "Cartify/Admin", resource_type: "image" },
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
    const uploadDir = path.resolve("uploads", "admin");
    await fs.mkdir(uploadDir, { recursive: true });
    const base = process.env.BASE_URL
      ? env.baseUrl.replace(/\/$/, "")
      : `${req.protocol}://${req.get("host")}`;
    for (const file of files) {
      const ext = MIME_TO_EXT[file.mimetype] || ".jpg";
      const fileName = `${crypto.randomUUID()}${ext}`;
      await fs.writeFile(path.join(uploadDir, fileName), file.buffer);
      urls.push(`${base}/uploads/admin/${fileName}`);
    }
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Images uploaded successfully.",
    data: { urls },
  });
});
