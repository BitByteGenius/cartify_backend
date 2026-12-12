import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { getAdminDashboardData } from "../services/adminDashboard.service.js";

// GET /api/admin/dashboard
export const getAdminDashboard = asyncHandler(async (req, res) => {
  const { preset = "30d", from, to, cityId } = req.query;

  const data = await getAdminDashboardData({
    adminUser: req.user,
    preset,
    from,
    to,
    cityId,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Master dashboard analytics fetched successfully.",
    data,
  });
});
