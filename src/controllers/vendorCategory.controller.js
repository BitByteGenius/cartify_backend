import Category from "../models/category.model.js";
import Product from "../models/product.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";

// GET /api/vendor/categories
// Read-only view of Super Admin-approved active categories with city product counts
export const getVendorCategories = asyncHandler(async (req, res) => {
  const [categories, productCounts] = await Promise.all([
    Category.find({ isActive: true }).sort({ name: 1 }).lean(),
    Product.aggregate([
      {
        $match: {
          vendorId: req.vendor._id,
          cityId: req.cityId,
        },
      },
      {
        $group: {
          _id: "$CategoryId",
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const countMap = new Map(
    productCounts.map((entry) => [String(entry._id || ""), entry.count])
  );

  const enriched = categories.map((cat) => ({
    ...cat,
    id: String(cat._id),
    productCount: countMap.get(String(cat._id)) || 0,
  }));

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Approved categories fetched successfully.",
    data: enriched,
  });
});
