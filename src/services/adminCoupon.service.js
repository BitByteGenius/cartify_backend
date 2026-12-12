import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export const computeOfferDiscount = ({
  coupon,
  orderAmount = 0,
  cityId = null,
  categoryIds = [],
  productIds = [],
  customerUsageCount = 0,
  now = new Date(),
}) => {
  if (!coupon) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Coupon not found.");
  }
  if (!coupon.isActive) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Coupon is inactive.");
  }
  if (coupon.startDate && new Date(coupon.startDate) > now) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Coupon campaign has not started yet.");
  }
  if (coupon.expiryDate && new Date(coupon.expiryDate) <= now) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Coupon has expired.");
  }

  const amount = Number(orderAmount) || 0;
  const minAmt = Number(coupon.minAmount || 0);
  if (amount > 0 && amount < minAmt) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Minimum order amount of ₹${minAmt} is required for this coupon.`
    );
  }

  if (
    coupon.usageLimit !== null &&
    coupon.usageLimit !== undefined &&
    Number(coupon.usageLimit) > 0 &&
    Number(coupon.usedCount || 0) >= Number(coupon.usageLimit)
  ) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Coupon usage limit reached.");
  }

  const perCust = Number(coupon.perCustomerLimit || 0);
  if (perCust > 0 && customerUsageCount >= perCust) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "You have reached the usage limit for this coupon."
    );
  }

  const scope = coupon.scope || "global";
  if (scope === "city") {
    const allowedCities = (coupon.cityIds || []).map((c) => String(c._id || c));
    if (allowedCities.length > 0 && (!cityId || !allowedCities.includes(String(cityId)))) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "This offer is not valid in your selected city."
      );
    }
  } else if (scope === "category") {
    const allowedCats = new Set((coupon.categoryIds || []).map(String));
    const hasMatch = categoryIds.some((id) => allowedCats.has(String(id)));
    if (allowedCats.size > 0 && !hasMatch) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "This offer is not applicable to items in your cart."
      );
    }
  } else if (scope === "product") {
    const allowedProds = new Set(
      (coupon.productIds || []).map((p) => String(p._id || p))
    );
    const hasMatch = productIds.some((id) => allowedProds.has(String(id)));
    if (allowedProds.size > 0 && !hasMatch) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "This offer is only valid on specific eligible products."
      );
    }
  }

  const type = coupon.discountType || "fixed";
  const value = Number(coupon.discountValue || coupon.discountAmount || 0);
  let discount = type === "percentage" ? (amount * value) / 100 : value;

  if (
    coupon.maxDiscountAmount !== null &&
    coupon.maxDiscountAmount !== undefined &&
    Number(coupon.maxDiscountAmount) > 0
  ) {
    discount = Math.min(discount, Number(coupon.maxDiscountAmount));
  }
  if (amount > 0) {
    discount = Math.min(discount, amount);
  }

  return round2(Math.max(discount, 0));
};
