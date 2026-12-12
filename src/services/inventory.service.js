import mongoose from "mongoose";
import Product from "../models/product.model.js";
import StockMovement from "../models/stockMovement.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";

export const computeStockAdjustment = ({
  currentStock,
  mode,
  stock,
  delta,
  type,
}) => {
  const previousStock = Number(currentStock) || 0;
  let newStock;
  let quantityChange;

  if (mode === "set") {
    newStock = Number(stock);
    if (!Number.isInteger(newStock) || newStock < 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Stock quantity must be a non-negative integer."
      );
    }
    quantityChange = newStock - previousStock;
  } else {
    const change = Number(delta);
    if (!Number.isInteger(change) || change === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Adjustment delta must be a non-zero integer."
      );
    }
    quantityChange = change;
    newStock = previousStock + change;
    if (newStock < 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Insufficient stock. Available: ${previousStock}, requested change: ${change}.`
      );
    }
  }

  const resolvedType =
    type ||
    (mode === "set"
      ? "manual_set"
      : quantityChange > 0
      ? "restock"
      : "adjustment");

  return {
    previousStock,
    newStock,
    quantityChange,
    type: resolvedType,
  };
};

export const reserveAndDeductOrderStock = async ({
  lineItems = [],
  actorId = null,
}) => {
  if (!Array.isArray(lineItems) || lineItems.length === 0) {
    return { deducted: [], inferredVendorId: null, inferredCityId: null };
  }

  const normalizedItems = [];
  for (const item of lineItems) {
    const rawId = String(item?.productId || "").trim();
    const qty = Number(item?.quantity || 1);
    if (!rawId || !mongoose.Types.ObjectId.isValid(rawId)) {
      continue;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Invalid quantity for product ${item?.title || rawId}.`
      );
    }
    normalizedItems.push({
      productId: rawId,
      variationId: String(item?.variationId || "").trim(),
      title: String(item?.title || ""),
      quantity: qty,
    });
  }

  if (normalizedItems.length === 0) {
    return { deducted: [], inferredVendorId: null, inferredCityId: null };
  }

  const deducted = [];
  let inferredVendorId = null;
  let inferredCityId = null;

  try {
    for (const item of normalizedItems) {
      const existing = await Product.findById(item.productId).select(
        "Title SKU Stock ProductVariations vendorId cityId isActive"
      );
      if (!existing) {
        continue;
      }
      if (existing.isActive === false) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `${existing.Title} is currently unavailable.`
        );
      }

      const hasMatchingVariation =
        item.variationId &&
        Array.isArray(existing.ProductVariations) &&
        existing.ProductVariations.some((v) => v.Id === item.variationId);

      const updated = hasMatchingVariation
        ? await Product.findOneAndUpdate(
            {
              _id: item.productId,
              Stock: { $gte: item.quantity },
              ProductVariations: {
                $elemMatch: {
                  Id: item.variationId,
                  Stock: { $gte: item.quantity },
                },
              },
            },
            {
              $inc: {
                Stock: -item.quantity,
                "ProductVariations.$.Stock": -item.quantity,
              },
            },
            { new: true }
          )
        : await Product.findOneAndUpdate(
            { _id: item.productId, Stock: { $gte: item.quantity } },
            { $inc: { Stock: -item.quantity } },
            { new: true }
          );

      if (!updated) {
        throw new ApiError(
          HTTP_STATUS.CONFLICT,
          `Insufficient stock for ${existing.Title}. Available: ${existing.Stock}.`
        );
      }

      const newStock = updated.Stock;
      const previousStock = newStock + item.quantity;

      if (!inferredVendorId && updated.vendorId) {
        inferredVendorId = updated.vendorId;
        inferredCityId = updated.cityId;
      }

      deducted.push({
        productId: updated._id,
        variationId: hasMatchingVariation ? item.variationId : "",
        vendorId: updated.vendorId,
        cityId: updated.cityId,
        productTitle: updated.Title,
        sku: updated.SKU || "",
        quantity: item.quantity,
        previousStock,
        newStock,
      });
    }
  } catch (err) {
    // Roll back any already-decremented items atomically
    await rollbackReservedStock(deducted);
    throw err;
  }

  return { deducted, inferredVendorId, inferredCityId };
};

export const rollbackReservedStock = async (deducted = []) => {
  for (const entry of deducted) {
    if (entry.variationId) {
      await Product.findOneAndUpdate(
        {
          _id: entry.productId,
          "ProductVariations.Id": entry.variationId,
        },
        {
          $inc: {
            Stock: entry.quantity,
            "ProductVariations.$.Stock": entry.quantity,
          },
        }
      );
    } else {
      await Product.findByIdAndUpdate(entry.productId, {
        $inc: { Stock: entry.quantity },
      });
    }
  }
};

export const recordOrderStockMovements = async ({
  deducted = [],
  orderId,
  actorId = null,
  actorRole = "user",
  type = "order_placed",
  reason = "Customer order placed",
}) => {
  const movements = deducted
    .filter((entry) => entry.vendorId && entry.cityId)
    .map((entry) => ({
      productId: entry.productId,
      vendorId: entry.vendorId,
      cityId: entry.cityId,
      productTitle: entry.productTitle,
      sku: entry.sku,
      type,
      quantityChange: type === "order_placed" ? -entry.quantity : entry.quantity,
      previousStock: entry.previousStock,
      newStock: entry.newStock,
      reason,
      orderId,
      actorId,
      actorRole,
    }));

  if (movements.length > 0) {
    await StockMovement.insertMany(movements);
  }
};
