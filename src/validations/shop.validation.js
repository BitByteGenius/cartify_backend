import { ORDER_STATUSES } from "../constants/httpStatus.js";
import { isNonEmptyString } from "./validate.js";

export const validateBanner = (req) => {
  const body = req.body || {};
  const errors = [];
  if (!isNonEmptyString(body.imageUrl ?? body.ImageUrl)) {
    errors.push("imageUrl is required");
  }
  if (!isNonEmptyString(body.targetScreen ?? body.TargetScreen)) {
    errors.push("targetScreen is required");
  }
  return errors;
};

export const validateCategory = (req) => {
  const body = req.body || {};
  const errors = [];
  if (!isNonEmptyString(body.name)) {
    errors.push("Category name is required");
  }
  if (!isNonEmptyString(body.image)) {
    errors.push("Category image is required");
  }
  return errors;
};

export const validateProduct = (req) => {
  const body = req.body || {};
  const errors = [];
  const title = body.Title ?? body.title;
  const price = body.Price ?? body.price;
  const thumbnail = body.Thumbnail ?? body.thumbnail;

  if (!isNonEmptyString(title)) {
    errors.push("Product title is required");
  }
  if (price === undefined || Number.isNaN(Number(price)) || Number(price) < 0) {
    errors.push("Valid product price is required");
  }
  if (!isNonEmptyString(thumbnail)) {
    errors.push("Product thumbnail is required");
  }
  return errors;
};

export const validateCoupon = (req) => {
  const body = req.body || {};
  const errors = [];
  if (!isNonEmptyString(body.code)) {
    errors.push("Coupon code is required");
  }
  if (
    body.discountAmount === undefined ||
    Number.isNaN(Number(body.discountAmount)) ||
    Number(body.discountAmount) < 0
  ) {
    errors.push("Valid discountAmount is required");
  }
  if (!body.expiryDate || Number.isNaN(Date.parse(body.expiryDate))) {
    errors.push("Valid expiryDate is required");
  }
  return errors;
};

export const validateOrderCreate = (req) => {
  const body = req.body || {};
  const errors = [];
  if (
    body.totalAmount === undefined ||
    Number.isNaN(Number(body.totalAmount)) ||
    Number(body.totalAmount) < 0
  ) {
    errors.push("Valid totalAmount is required");
  }
  if (!isNonEmptyString(body.paymentMethod)) {
    errors.push("paymentMethod is required");
  }
  if (!body.items || typeof body.items !== "object") {
    errors.push("Order items payload is required");
  }
  return errors;
};

export const validateOrderStatusUpdate = (req) => {
  const body = req.body || {};
  if (!ORDER_STATUSES.includes(body.status)) {
    return [`status must be one of: ${ORDER_STATUSES.join(", ")}`];
  }
  return [];
};

const validateVendorProductPayload = (req, { partial = false } = {}) => {
  const body = req.body || {};
  const errors = [];

  const title = body.Title ?? body.title;
  const price = body.Price ?? body.price ?? body.mrp;
  const salePrice = body.SalePrice ?? body.salePrice ?? body.sellingPrice;
  const stock = body.Stock ?? body.stock;
  const thumbnail = body.Thumbnail ?? body.thumbnail;
  const images = body.Images ?? body.images;

  if (!partial || title !== undefined) {
    if (!isNonEmptyString(title)) {
      errors.push("Product name is required");
    }
  }

  if (!partial || price !== undefined) {
    if (price === undefined || Number.isNaN(Number(price)) || Number(price) < 0) {
      errors.push("Valid MRP (Price) is required");
    }
  }

  if (salePrice !== undefined) {
    if (Number.isNaN(Number(salePrice)) || Number(salePrice) < 0) {
      errors.push("Selling price cannot be negative");
    } else if (
      price !== undefined &&
      !Number.isNaN(Number(price)) &&
      Number(salePrice) > Number(price)
    ) {
      errors.push("Selling price cannot exceed MRP");
    }
  }

  if (!partial || stock !== undefined) {
    if (
      stock === undefined ||
      Number.isNaN(Number(stock)) ||
      Number(stock) < 0 ||
      !Number.isInteger(Number(stock))
    ) {
      errors.push("Stock quantity must be a non-negative integer");
    }
  }

  if (!partial) {
    const hasImages = Array.isArray(images) && images.some(isNonEmptyString);
    if (!isNonEmptyString(thumbnail) && !hasImages) {
      errors.push("At least one product image is required");
    }
  }

  const variations = body.ProductVariations ?? body.productVariations;
  if (variations !== undefined) {
    if (!Array.isArray(variations)) {
      errors.push("ProductVariations must be an array");
    } else {
      variations.forEach((v, idx) => {
        const vPrice = Number(v?.Price ?? v?.price);
        const vSale = v?.SalePrice ?? v?.salePrice;
        const vStock = Number(v?.Stock ?? v?.stock ?? 0);
        if (Number.isNaN(vPrice) || vPrice < 0) {
          errors.push(`Variation #${idx + 1} requires a valid MRP`);
        }
        if (vSale !== undefined) {
          const saleNum = Number(vSale);
          if (Number.isNaN(saleNum) || saleNum < 0) {
            errors.push(`Variation #${idx + 1} selling price cannot be negative`);
          } else if (!Number.isNaN(vPrice) && saleNum > vPrice) {
            errors.push(`Variation #${idx + 1} selling price cannot exceed MRP`);
          }
        }
        if (Number.isNaN(vStock) || vStock < 0 || !Number.isInteger(vStock)) {
          errors.push(`Variation #${idx + 1} stock must be a non-negative integer`);
        }
      });
    }
  }

  return errors;
};

export const validateVendorProductCreate = (req) =>
  validateVendorProductPayload(req, { partial: false });

export const validateVendorProductUpdate = (req) =>
  validateVendorProductPayload(req, { partial: true });

export const validateProductStatusToggle = (req) => {
  const body = req.body || {};
  if (typeof body.isActive !== "boolean") {
    return ["isActive must be a boolean"];
  }
  return [];
};

export const validateStockAdjustment = (req) => {
  const body = req.body || {};
  const mode = body.mode || "adjust";
  const errors = [];

  if (mode !== "set" && mode !== "adjust") {
    errors.push("mode must be 'set' or 'adjust'");
    return errors;
  }

  if (mode === "set") {
    const val = Number(body.stock);
    if (body.stock === undefined || !Number.isInteger(val) || val < 0) {
      errors.push("stock must be a non-negative integer");
    }
  } else {
    const val = Number(body.delta);
    if (body.delta === undefined || !Number.isInteger(val) || val === 0) {
      errors.push("delta must be a non-zero integer");
    }
  }

  const allowedTypes = [
    "restock",
    "manual_set",
    "adjustment",
    "damaged",
    "expired",
  ];
  if (body.type !== undefined && !allowedTypes.includes(body.type)) {
    errors.push(`type must be one of: ${allowedTypes.join(", ")}`);
  }

  return errors;
};

export const validateVendorOrderStatusUpdate = (req) => {
  const body = req.body || {};
  if (!ORDER_STATUSES.includes(String(body.status || "").toLowerCase())) {
    return [`status must be one of: ${ORDER_STATUSES.join(", ")}`];
  }
  return [];
};

export const validateVendorOrderReject = (req) => {
  const body = req.body || {};
  if (!isNonEmptyString(body.reason) || body.reason.trim().length < 3) {
    return ["Rejection reason must be at least 3 characters"];
  }
  return [];
};

export const validateVendorOffer = (req) => {
  const body = req.body || {};
  const errors = [];
  const type = body.discountType || "percentage";

  if (type !== "percentage" && type !== "fixed") {
    errors.push("discountType must be 'percentage' or 'fixed'");
  }
  const value = Number(body.discountValue);
  if (body.discountValue === undefined || Number.isNaN(value) || value <= 0) {
    errors.push("discountValue must be greater than 0");
  }
  if (body.startDate && Number.isNaN(Date.parse(body.startDate))) {
    errors.push("Invalid startDate");
  }
  if (body.endDate && Number.isNaN(Date.parse(body.endDate))) {
    errors.push("Invalid endDate");
  }
  return errors;
};
