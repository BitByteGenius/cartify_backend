import Product from "../models/product.model.js";
import StockMovement from "../models/stockMovement.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { computeStockAdjustment } from "../services/inventory.service.js";
import { notifyIfLowOrOutOfStock } from "../services/vendorNotification.service.js";

// GET /api/vendor/inventory
export const getVendorInventory = asyncHandler(async (req, res) => {
  const baseScope = {
    vendorId: req.vendor._id,
    cityId: req.cityId,
  };

  const filter = { ...baseScope };
  const stockFilter = String(req.query.filter || "all");

  if (stockFilter === "out_of_stock") {
    filter.Stock = { $lte: 0 };
  } else if (stockFilter === "low_stock") {
    filter.$expr = {
      $and: [
        { $gt: ["$Stock", 0] },
        { $lte: ["$Stock", { $ifNull: ["$lowStockThreshold", 10] }] },
      ],
    };
  } else if (stockFilter === "healthy") {
    filter.$expr = {
      $gt: ["$Stock", { $ifNull: ["$lowStockThreshold", 10] }],
    };
  }

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [{ Title: regex }, { SKU: regex }];
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const [items, total, allScoped] = await Promise.all([
    Product.find(filter).sort({ Stock: 1, Title: 1 }).skip(skip).limit(limit),
    Product.countDocuments(filter),
    Product.find(baseScope).select("Stock lowStockThreshold").lean(),
  ]);

  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const p of allScoped) {
    const stock = Number(p.Stock ?? 0);
    const threshold = Number(p.lowStockThreshold ?? 10);
    if (stock <= 0) {
      outOfStockCount += 1;
    } else if (stock <= threshold) {
      lowStockCount += 1;
      inStockCount += 1;
    } else {
      inStockCount += 1;
    }
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Inventory fetched successfully.",
    data: {
      items,
      summary: {
        totalProducts: allScoped.length,
        inStockCount,
        lowStockCount,
        outOfStockCount,
      },
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// PATCH /api/vendor/inventory/:productId/adjust
export const adjustVendorStock = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  const {
    mode = "adjust",
    stock,
    delta,
    type,
    reason = "",
    note = "",
  } = req.body;

  const product = await Product.findOne({
    _id: productId,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  });

  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  const adjustment = computeStockAdjustment({
    currentStock: product.Stock,
    mode,
    stock,
    delta,
    type,
  });

  if (adjustment.quantityChange === 0) {
    return sendSuccess(res, {
      statusCode: HTTP_STATUS.OK,
      message: "Stock unchanged.",
      data: { product, movement: null },
    });
  }

  // Atomic guard preventing concurrent negative stock
  const query = {
    _id: product._id,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  };
  if (mode !== "set" && adjustment.quantityChange < 0) {
    query.Stock = { $gte: Math.abs(adjustment.quantityChange) };
  }

  const updated = await Product.findOneAndUpdate(
    query,
    mode === "set"
      ? { $set: { Stock: adjustment.newStock } }
      : { $inc: { Stock: adjustment.quantityChange } },
    { new: true, runValidators: true }
  );

  if (!updated) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Stock changed concurrently. Please refresh and try again."
    );
  }

  const movement = await StockMovement.create({
    productId: updated._id,
    vendorId: req.vendor._id,
    cityId: req.cityId,
    productTitle: updated.Title,
    sku: updated.SKU || "",
    type: adjustment.type,
    quantityChange: adjustment.quantityChange,
    previousStock: adjustment.previousStock,
    newStock: updated.Stock,
    reason: String(reason).trim(),
    note: String(note).trim(),
    actorId: req.vendor._id,
    actorRole: "vendor",
  });

  await notifyIfLowOrOutOfStock({
    product: updated,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Stock updated successfully.",
    data: {
      product: updated,
      movement,
    },
  });
});

// GET /api/vendor/inventory/history & GET /api/vendor/inventory/:productId/history
export const getVendorStockHistory = asyncHandler(async (req, res) => {
  const filter = {
    vendorId: req.vendor._id,
    cityId: req.cityId,
  };

  if (req.params.productId) {
    filter.productId = req.params.productId;
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    StockMovement.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    StockMovement.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Stock movement history fetched successfully.",
    data: items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});
