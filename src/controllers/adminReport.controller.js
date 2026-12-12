import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import {
  buildSimplePdfBuffer,
  generateReportData,
} from "../services/adminReport.service.js";

// GET /api/admin/reports/generate
export const generateAdminReport = asyncHandler(async (req, res) => {
  const format = String(req.query.format || "json").toLowerCase();
  const report = await generateReportData({
    type: req.query.type || "vendor_revenue",
    period: req.query.period || "30d",
    from: req.query.from,
    to: req.query.to,
    cityId: req.query.cityId,
    vendorId: req.query.vendorId,
  });

  if (format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${report.filenameBase}.csv"`
    );
    return res.status(HTTP_STATUS.OK).send(report.csv);
  }

  if (format === "excel" || format === "xls") {
    const bomCsv = `\uFEFF${report.csv}`;
    res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${report.filenameBase}.xls"`
    );
    return res.status(HTTP_STATUS.OK).send(bomCsv);
  }

  if (format === "pdf") {
    const pdfBuffer = buildSimplePdfBuffer({
      title: report.title,
      subtitle: `Generated: ${report.generatedAt.slice(0, 10)} | Period: ${report.period} | Rows: ${report.totalRows}`,
      columns: report.columns,
      rows: report.rows,
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${report.filenameBase}.pdf"`
    );
    return res.status(HTTP_STATUS.OK).send(pdfBuffer);
  }

  const pdfBase64 = buildSimplePdfBuffer({
    title: report.title,
    subtitle: `Generated: ${report.generatedAt.slice(0, 10)} | Period: ${report.period} | Rows: ${report.totalRows}`,
    columns: report.columns,
    rows: report.rows,
  }).toString("base64");

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Report generated successfully.",
    data: {
      ...report,
      pdfBase64,
    },
  });
});
