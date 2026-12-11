import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import {
  buildEarningsCsvReport,
  getVendorFinanceData,
} from "../services/vendorFinance.service.js";

// GET /api/vendor/earnings
export const getVendorEarnings = asyncHandler(async (req, res) => {
  const data = await getVendorFinanceData({
    vendor: req.vendor,
    cityId: req.cityId,
    period: req.query.period,
    from: req.query.from,
    to: req.query.to,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor earnings fetched successfully.",
    data,
  });
});

// GET /api/vendor/earnings/report
export const getVendorEarningsReport = asyncHandler(async (req, res) => {
  const financeData = await getVendorFinanceData({
    vendor: req.vendor,
    cityId: req.cityId,
    period: req.query.period,
    from: req.query.from,
    to: req.query.to,
  });

  const csv = buildEarningsCsvReport({
    summary: financeData.summary,
    transactions: financeData.transactions,
    vendor: req.vendor,
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `cartify-earnings-${dateTag}.csv`;

  if (req.query.format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.status(HTTP_STATUS.OK).send(csv);
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Earnings report generated successfully.",
    data: {
      filename,
      generatedAt: new Date().toISOString(),
      csv,
      summary: financeData.summary,
    },
  });
});
