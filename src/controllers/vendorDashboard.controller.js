import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { getVendorDashboardData } from "../services/vendorDashboard.service.js";

// GET /api/vendor/dashboard
export const getVendorDashboard = asyncHandler(async (req, res) => {
  const dashboard = await getVendorDashboardData({
    vendor: req.vendor,
    cityId: req.cityId,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor dashboard fetched successfully",
    data: dashboard,
  });
});
