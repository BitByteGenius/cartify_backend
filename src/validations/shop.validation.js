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
