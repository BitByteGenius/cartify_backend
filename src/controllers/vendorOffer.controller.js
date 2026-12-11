import Product from "../models/product.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";

export const computeDiscountedSalePrice = ({
  mrp,
  discountType,
  discountValue,
  isActive,
}) => {
  const price = Number(mrp || 0);
  const val = Number(discountValue || 0);

  if (!isActive || val <= 0) {
    return 0;
  }

  if (discountType === "percentage") {
    if (val <= 0 || val > 95) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Percentage discount must be between 1 and 95."
      );
    }
    return Math.round((price * (1 - val / 100)) * 100) / 100;
  }

  if (val <= 0 || val >= price) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Fixed discount must be positive and less than product MRP."
    );
  }
  return Math.round((price - val) * 100) / 100;
};

const ensureDiscountPermission = (vendor) => {
  if (vendor.vendorProfile?.canManageDiscounts === false) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "Product discount management is disabled for your account by Super Admin."
    );
  }
};

// GET /api/vendor/offers
export const getVendorOffers = asyncHandler(async (req, res) => {
  const products = await Product.find({
    vendorId: req.vendor._id,
    cityId: req.cityId,
  })
    .select("Title Price SalePrice Thumbnail discountConfig isActive")
    .sort({ updatedAt: -1 });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product offers fetched successfully.",
    data: products,
  });
});

// PUT /api/vendor/offers/:productId
export const upsertVendorOffer = asyncHandler(async (req, res) => {
  ensureDiscountPermission(req.vendor);

  const product = await Product.findOne({
    _id: req.params.productId,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  });

  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  const {
    discountType = "percentage",
    discountValue = 0,
    startDate = null,
    endDate = null,
    isActive = true,
  } = req.body;

  const parsedStart = startDate ? new Date(startDate) : null;
  const parsedEnd = endDate ? new Date(endDate) : null;
  if (parsedStart && parsedEnd && parsedEnd < parsedStart) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Discount expiry date must be on or after start date."
    );
  }

  const salePrice = computeDiscountedSalePrice({
    mrp: product.Price,
    discountType,
    discountValue,
    isActive: Boolean(isActive),
  });

  product.discountConfig = {
    discountType,
    discountValue: Number(discountValue),
    startDate: parsedStart,
    endDate: parsedEnd,
    isActive: Boolean(isActive),
  };
  product.SalePrice = salePrice;

  await product.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Product discount saved successfully.",
    data: product,
  });
});

// PATCH /api/vendor/offers/:productId/toggle
export const toggleVendorOffer = asyncHandler(async (req, res) => {
  ensureDiscountPermission(req.vendor);

  const product = await Product.findOne({
    _id: req.params.productId,
    vendorId: req.vendor._id,
    cityId: req.cityId,
  });

  if (!product) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Product not found.");
  }

  const nextActive = Boolean(req.body.isActive);
  const currentConfig = product.discountConfig || {
    discountType: "percentage",
    discountValue: 0,
    startDate: null,
    endDate: null,
  };

  if (nextActive && Number(currentConfig.discountValue || 0) <= 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Configure a discount value before activating."
    );
  }

  product.discountConfig = {
    ...currentConfig,
    isActive: nextActive,
  };
  product.SalePrice = computeDiscountedSalePrice({
    mrp: product.Price,
    discountType: currentConfig.discountType,
    discountValue: currentConfig.discountValue,
    isActive: nextActive,
  });

  await product.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: nextActive ? "Discount activated." : "Discount deactivated.",
    data: product,
  });
});
