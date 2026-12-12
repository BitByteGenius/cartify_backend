import mongoose from "mongoose";
import Category from "../models/category.model.js";
import City from "../models/city.model.js";
import Coupon from "../models/coupon.model.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import Settlement from "../models/settlement.model.js";
import User from "../models/user.model.js";
import { resolveAdminDashboardRange } from "./adminDashboard.service.js";
import { getAdminFinanceSummary, listSettlements } from "./adminFinance.service.js";
import { computeCustomerMetrics } from "./adminCustomer.service.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";

export const REPORT_TYPES = [
  "city_revenue",
  "vendor_revenue",
  "product_sales",
  "category_sales",
  "orders",
  "customers",
  "commissions",
  "settlements",
  "coupons",
];

const EXCLUDED_FROM_REVENUE = new Set(["cancelled", "returned"]);
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export const escapeCsvCell = (val) => {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

export const rowsToCsv = (columns, rows) => {
  const lines = [columns.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return lines.join("\n");
};

export const buildSimplePdfBuffer = ({ title, subtitle = "", columns = [], rows = [] }) => {
  const sanitizeAscii = (s) =>
    String(s ?? "")
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");

  const lines = [
    title,
    ...(subtitle ? [subtitle] : []),
    "-".repeat(86),
    columns.join(" | "),
    "-".repeat(86),
    ...rows.slice(0, 42).map((r) => r.map((c) => String(c ?? "")).join(" | ")),
  ];
  if (rows.length > 42) {
    lines.push(`... (${rows.length - 42} additional rows truncated in PDF preview)`);
  }

  let contentStream = "BT\n/F1 10 Tf\n40 760 Td\n14 TL\n";
  for (const line of lines) {
    const trimmed = sanitizeAscii(line).slice(0, 105);
    contentStream += `(${trimmed}) Tj\nT*\n`;
  }
  contentStream += "ET\n";

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(contentStream, "ascii")} >>\nstream\n${contentStream}endstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, "ascii");
};

export const generateReportData = async ({
  type = "vendor_revenue",
  period = "30d",
  from,
  to,
  cityId,
  vendorId,
} = {}) => {
  const cleanType = String(type || "vendor_revenue").toLowerCase();
  if (!REPORT_TYPES.includes(cleanType)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Unsupported report type '${type}'. Allowed: ${REPORT_TYPES.join(", ")}`
    );
  }

  const range =
    String(period).toLowerCase() === "all"
      ? null
      : resolveAdminDashboardRange({ preset: period, from, to });

  const orderFilter = {};
  if (range) {
    orderFilter.orderDate = { $gte: range.startDate, $lte: range.endDate };
  }
  if (cityId && mongoose.isValidObjectId(cityId)) orderFilter.cityId = cityId;
  if (vendorId && mongoose.isValidObjectId(vendorId)) orderFilter.vendorId = vendorId;

  let title = "Report";
  let columns = [];
  let rows = [];

  if (cleanType === "city_revenue") {
    title = "City-Wise Revenue Report";
    const finance = await getAdminFinanceSummary({ period, from, to, cityId });
    columns = [
      "City",
      "Code",
      "Orders",
      "Gross Sales",
      "Marketplace Commission",
      "Vendor Net Earnings",
      "Paid Settlements",
    ];
    rows = finance.cityBreakdown.map((c) => [
      c.cityName,
      c.code,
      c.ordersCount,
      c.grossSales,
      c.marketplaceCommission,
      c.vendorEarnings,
      c.paidSettlements,
    ]);
  } else if (cleanType === "vendor_revenue" || cleanType === "commissions") {
    title =
      cleanType === "commissions"
        ? "Vendor Commission Report"
        : "Vendor-Wise Revenue Report";
    const finance = await getAdminFinanceSummary({ period, from, to, cityId, vendorId });
    columns = [
      "Vendor",
      "City",
      "Commission Rule",
      "Weekly Net",
      "Monthly Net",
      "Gross Sales",
      "Commission Earned",
      "Total Net Earnings",
      "Paid Out",
      "Available Balance",
    ];
    rows = finance.vendorBalances.map((v) => [
      v.businessName,
      v.cityName,
      v.commissionType === "fixed"
        ? `Fixed ${v.commissionValue}`
        : `${v.commissionValue}%`,
      v.weeklyEarnings,
      v.monthlyEarnings,
      v.grossSales,
      v.marketplaceCommission,
      v.netEarnings,
      v.paidSettlement,
      v.availableForSettlement,
    ]);
  } else if (cleanType === "settlements") {
    title = "Vendor Settlement Report";
    const data = await listSettlements({
      page: 1,
      limit: 100,
      cityId,
      vendorId,
      from: range?.startDate?.toISOString(),
      to: range?.endDate?.toISOString(),
    });
    columns = [
      "Settlement #",
      "Vendor",
      "City",
      "Amount",
      "Status",
      "Method",
      "Reference ID",
      "Date",
    ];
    rows = data.items.map((s) => [
      s.settlementNumber,
      s.vendorName,
      s.cityName,
      s.amount,
      s.status,
      s.paymentMethod,
      s.referenceId || "-",
      s.settlementDate ? new Date(s.settlementDate).toISOString().slice(0, 10) : "",
    ]);
  } else if (cleanType === "customers") {
    title = "City-Wise Customer Report";
    const custFilter = { role: "user" };
    if (cityId && mongoose.isValidObjectId(cityId)) {
      custFilter.selectedCityId = cityId;
    }
    const [customers, custOrders, cities] = await Promise.all([
      User.find(custFilter)
        .select("firstName lastName email phoneNumber selectedCityId isActive isBlocked createdAt")
        .lean(),
      Order.find(orderFilter)
        .select("userId cityId totalAmount status orderDate")
        .lean(),
      City.find().select("name code").lean(),
    ]);
    const metrics = computeCustomerMetrics({
      customers,
      orders: custOrders,
      cities,
    });
    columns = [
      "Customer Name",
      "Email",
      "Phone",
      "City",
      "Status",
      "Total Orders",
      "Completed Orders",
      "Lifetime Value",
      "Avg Order Value",
    ];
    rows = metrics.items.map((c) => [
      c.fullName,
      c.email,
      c.phoneNumber || "-",
      c.cityName,
      c.isBlocked ? "Blocked" : "Active",
      c.totalOrders,
      c.completedOrders,
      c.lifetimeValue,
      c.averageOrderValue,
    ]);
  } else if (cleanType === "coupons") {
    title = "Coupon & Offer Performance Report";
    const couponFilter = {};
    if (cityId && mongoose.isValidObjectId(cityId)) couponFilter.cityId = cityId;
    const coupons = await Coupon.find(couponFilter).populate("cityId", "name").lean();
    columns = [
      "Code",
      "Title",
      "Scope",
      "City",
      "Discount",
      "Usage Count",
      "Total Discounts Given",
      "Revenue Generated",
      "Active",
    ];
    rows = coupons.map((c) => [
      c.code,
      c.title || c.code,
      c.scope || "global",
      c.cityId?.name || "Global",
      c.discountType === "fixed" ? `INR ${c.discountValue}` : `${c.discountValue}%`,
      Number(c.usageCount || 0),
      round2(c.totalDiscountsGiven || 0),
      round2(c.revenueGenerated || 0),
      c.isActive ? "Yes" : "No",
    ]);
  } else if (cleanType === "orders") {
    title = "Orders Summary Report";
    const orders = await Order.find(orderFilter)
      .populate("cityId", "name")
      .populate("vendorId", "vendorProfile email")
      .populate("userId", "firstName lastName email")
      .sort({ orderDate: -1 })
      .limit(200)
      .lean();
    columns = [
      "Order ID",
      "Date",
      "City",
      "Vendor",
      "Customer",
      "Status",
      "Payment Status",
      "Total Amount",
    ];
    rows = orders.map((o) => [
      `#${String(o._id).slice(-8).toUpperCase()}`,
      o.orderDate ? new Date(o.orderDate).toISOString().slice(0, 10) : "",
      o.cityId?.name || "Unassigned",
      o.vendorId?.vendorProfile?.businessName || o.vendorId?.email || "Vendor",
      o.userId
        ? `${o.userId.firstName || ""} ${o.userId.lastName || ""}`.trim() ||
          o.userId.email
        : "Customer",
      o.status,
      o.paymentStatus,
      round2(o.totalAmount || 0),
    ]);
  } else if (cleanType === "product_sales" || cleanType === "category_sales") {
    const [orders, products, categories] = await Promise.all([
      Order.find(orderFilter).select("status items").lean(),
      Product.find(cityId && mongoose.isValidObjectId(cityId) ? { cityId } : {})
        .populate("cityId", "name")
        .populate("vendorId", "vendorProfile")
        .lean(),
      Category.find().lean(),
    ]);

    const productById = new Map(products.map((p) => [String(p._id), p]));
    const catNameById = new Map(categories.map((c) => [String(c._id), c.name]));
    const salesByProduct = new Map();
    const salesByCategory = new Map();

    for (const order of orders) {
      if (EXCLUDED_FROM_REVENUE.has(String(order.status || "").toLowerCase())) {
        continue;
      }
      const lineItems = Array.isArray(order.items?.items) ? order.items.items : [];
      for (const li of lineItems) {
        const pid = String(li.productId || "");
        const qty = Number(li.quantity || 1);
        const rev = Number(li.totalPrice ?? (Number(li.price || 0) * qty));
        const prod = productById.get(pid);
        const pname = li.title || prod?.Title || pid || "Product";

        const curP = salesByProduct.get(pid || pname) || {
          name: pname,
          sku: prod?.SKU || "-",
          city: prod?.cityId?.name || "-",
          vendor: prod?.vendorId?.vendorProfile?.businessName || "-",
          units: 0,
          revenue: 0,
        };
        curP.units += qty;
        curP.revenue = round2(curP.revenue + rev);
        salesByProduct.set(pid || pname, curP);

        const cid = String(prod?.CategoryId || "");
        const cname = catNameById.get(cid) || li.category || "Uncategorized";
        const curC = salesByCategory.get(cname) || {
          name: cname,
          units: 0,
          revenue: 0,
        };
        curC.units += qty;
        curC.revenue = round2(curC.revenue + rev);
        salesByCategory.set(cname, curC);
      }
    }

    if (cleanType === "product_sales") {
      title = "Product Sales Report";
      columns = ["Product", "SKU", "City", "Vendor", "Units Sold", "Revenue"];
      rows = [...salesByProduct.values()]
        .sort((a, b) => b.revenue - a.revenue)
        .map((p) => [p.name, p.sku, p.city, p.vendor, p.units, p.revenue]);
    } else {
      title = "Category Sales Report";
      columns = ["Category", "Units Sold", "Revenue"];
      rows = [...salesByCategory.values()]
        .sort((a, b) => b.revenue - a.revenue)
        .map((c) => [c.name, c.units, c.revenue]);
    }
  }

  const csv = rowsToCsv(columns, rows);
  const dateTag = new Date().toISOString().slice(0, 10);
  return {
    type: cleanType,
    title,
    generatedAt: new Date().toISOString(),
    period,
    cityId: cityId || null,
    columns,
    rows,
    totalRows: rows.length,
    csv,
    filenameBase: `cartify-${cleanType}-${dateTag}`,
  };
};
