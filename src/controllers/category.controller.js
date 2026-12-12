import mongoose from "mongoose";
import Category from "../models/category.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";

// GET /api/categories
export const getCategories = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.featured !== undefined) {
    filter.isFeatured = req.query.featured === "true";
  }
  if (req.query.active !== undefined) {
    filter.isActive = req.query.active === "true";
  }
  if (req.query.parentId !== undefined) {
    filter.parentId =
      req.query.parentId === "null" ? null : req.query.parentId;
  }
  if (req.query.cityId && mongoose.Types.ObjectId.isValid(String(req.query.cityId))) {
    const cid = new mongoose.Types.ObjectId(String(req.query.cityId));
    filter.$or = [
      { visibility: { $ne: "selected_cities" } },
      { cityIds: cid },
    ];
  }

  const categories = await Category.find(filter).sort({ displayOrder: 1, name: 1 });
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Categories fetched successfully.",
    data: categories,
  });
});

// GET /api/categories/:id
export const getCategoryById = asyncHandler(async (req, res) => {
  const category = await Category.findById(req.params.id);
  if (!category) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Category not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Category fetched successfully.",
    data: category,
  });
});

// POST /api/categories
export const createCategory = asyncHandler(async (req, res) => {
  const { name, parentId = null, image, isActive = true, isFeatured = false } =
    req.body;

  const category = await Category.create({
    name: name.trim(),
    parentId,
    image: image.trim(),
    isActive,
    isFeatured,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Category created successfully.",
    data: category,
  });
});

// PUT /api/categories/:id
export const updateCategory = asyncHandler(async (req, res) => {
  const allowed = ["name", "parentId", "image", "isActive", "isFeatured"];
  const updates = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }

  const category = await Category.findByIdAndUpdate(req.params.id, updates, {
    new: true,
    runValidators: true,
  });

  if (!category) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Category not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Category updated successfully.",
    data: category,
  });
});

// DELETE /api/categories/:id
export const deleteCategory = asyncHandler(async (req, res) => {
  const category = await Category.findByIdAndDelete(req.params.id);
  if (!category) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Category not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Category deleted successfully.",
  });
});
