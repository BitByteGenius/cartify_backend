import Category from "../models/category.model.js";
import Product from "../models/product.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { recordAuditLog } from "../services/audit.service.js";

// GET /api/admin/categories
export const getAdminCategories = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status === "active") filter.isActive = true;
  else if (req.query.status === "inactive") filter.isActive = false;

  if (req.query.parentId === "null") filter.parentId = null;
  else if (req.query.parentId) filter.parentId = String(req.query.parentId);

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [{ name: regex }, { description: regex }];
  }

  const [categories, productCounts] = await Promise.all([
    Category.find(filter)
      .populate("cityIds", "name code")
      .sort({ displayOrder: 1, name: 1 })
      .lean(),
    Product.aggregate([
      {
        $group: {
          _id: "$CategoryId",
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const countMap = new Map(productCounts.map((c) => [String(c._id), c.count]));
  const nameMap = new Map(categories.map((c) => [String(c._id), c.name]));

  const formatted = categories.map((cat) => {
    const id = String(cat._id);
    const parentName = cat.parentId ? nameMap.get(String(cat.parentId)) || null : null;
    return {
      ...cat,
      id,
      parentName,
      productCount: countMap.get(id) || 0,
      cities: Array.isArray(cat.cityIds)
        ? cat.cityIds.map((c) => ({
            id: String(c._id || c),
            name: c.name || "",
            code: c.code || "",
          }))
        : [],
      cityIds: Array.isArray(cat.cityIds)
        ? cat.cityIds.map((c) => String(c._id || c))
        : [],
    };
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Categories fetched successfully.",
    data: formatted,
  });
});

// POST /api/admin/categories
export const createAdminCategory = asyncHandler(async (req, res) => {
  const {
    name,
    description = "",
    parentId = null,
    image,
    icon = "",
    displayOrder = 0,
    visibility = "all",
    cityIds = [],
    isActive = true,
    isFeatured = false,
  } = req.body;

  const category = await Category.create({
    name: String(name).trim(),
    description: String(description).trim(),
    parentId: parentId ? String(parentId).trim() : null,
    image: String(image).trim(),
    icon: String(icon).trim(),
    displayOrder: Number(displayOrder) || 0,
    visibility,
    cityIds: visibility === "selected_cities" ? cityIds : [],
    isActive: Boolean(isActive),
    isFeatured: Boolean(isFeatured),
  });

  await recordAuditLog({
    req,
    action: "CATEGORY_CREATED",
    entityType: "category",
    entityId: category._id,
    updatedValue: { name: category.name, parentId: category.parentId },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Category created successfully.",
    data: category,
  });
});

// PUT /api/admin/categories/:id
export const updateAdminCategory = asyncHandler(async (req, res) => {
  const existing = await Category.findById(req.params.id);
  if (!existing) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Category not found.");
  }

  const previous = existing.toJSON();
  const {
    name,
    description,
    parentId,
    image,
    icon,
    displayOrder,
    visibility,
    cityIds,
    isActive,
    isFeatured,
  } = req.body;

  if (name !== undefined) existing.name = String(name).trim();
  if (description !== undefined) existing.description = String(description).trim();
  if (parentId !== undefined) {
    existing.parentId = parentId && String(parentId) !== String(existing._id)
      ? String(parentId).trim()
      : null;
  }
  if (image !== undefined) existing.image = String(image).trim();
  if (icon !== undefined) existing.icon = String(icon).trim();
  if (displayOrder !== undefined) existing.displayOrder = Number(displayOrder) || 0;
  if (visibility !== undefined) existing.visibility = visibility;
  if (cityIds !== undefined) {
    existing.cityIds =
      (visibility ?? existing.visibility) === "selected_cities" ? cityIds : [];
  }
  if (isActive !== undefined) existing.isActive = Boolean(isActive);
  if (isFeatured !== undefined) existing.isFeatured = Boolean(isFeatured);

  await existing.save();

  await recordAuditLog({
    req,
    action: "CATEGORY_UPDATED",
    entityType: "category",
    entityId: existing._id,
    previousValue: { name: previous.name, isActive: previous.isActive },
    updatedValue: { name: existing.name, isActive: existing.isActive },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Category updated successfully.",
    data: existing,
  });
});

// PATCH /api/admin/categories/reorder
export const reorderAdminCategories = asyncHandler(async (req, res) => {
  const ops = req.body.orders.map((item) => ({
    updateOne: {
      filter: { _id: item.id },
      update: { $set: { displayOrder: Number(item.displayOrder) } },
    },
  }));

  await Category.bulkWrite(ops);

  await recordAuditLog({
    req,
    action: "CATEGORIES_REORDERED",
    entityType: "category",
    updatedValue: { orders: req.body.orders },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Category display order updated.",
  });
});

// DELETE /api/admin/categories/:id
export const deleteAdminCategory = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Category not found.");
  }

  const childCount = await Category.countDocuments({ parentId: String(category._id) });
  if (childCount > 0) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Cannot delete a category with active subcategories. Remove or reassign subcategories first."
    );
  }

  await Category.findByIdAndDelete(category._id);

  await recordAuditLog({
    req,
    action: "CATEGORY_DELETED",
    entityType: "category",
    entityId: category._id,
    previousValue: { name: category.name },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Category deleted successfully.",
  });
});
