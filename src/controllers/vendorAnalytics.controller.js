import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { getVendorAnalyticsData } from "../services/vendorAnalytics.service.js";

// GET /api/vendor/analytics
export const getVendorAnalytics = asyncHandler(async (req, res) => {
  const analytics = await getVendorAnalyticsData({
    vendor: req.vendor,
    cityId: req.cityId,
    preset: req.query.preset,
    from: req.query.from,
    to: req.query.to,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor analytics fetched successfully.",
    data: analytics,
  });
});
