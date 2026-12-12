import AuditLog from "../models/auditLog.model.js";
import AuthSession from "../models/authSession.model.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import Settlement from "../models/settlement.model.js";
import { computeDashboardMetrics } from "./vendorDashboard.service.js";
import { computeVendorFinanceSummary } from "./vendorFinance.service.js";

export const computeVendorAdminDashboard = ({
  vendor,
  orders = [],
  products = [],
  settlements = [],
  loginHistory = [],
  recentActivity = [],
}) => {
  const commissionRate = vendor.vendorProfile?.commissionRate ?? 10;

  const dashMetrics = computeDashboardMetrics({
    orders,
    products,
    commissionRate,
  });

  const finance = computeVendorFinanceSummary({
    orders,
    settlements,
    commissionRate,
  });

  const activeProducts = products.filter((p) => p.isActive !== false).length;
  const cancelledOrders = dashMetrics.orderOverview.cancelled || 0;

  const safeVendor =
    typeof vendor.toSafeJSON === "function" ? vendor.toSafeJSON() : { ...vendor };

  return {
    vendor: safeVendor,
    stats: {
      totalSales: finance.summary.totalSalesCount,
      totalOrders: dashMetrics.stats.totalOrders,
      totalProducts: dashMetrics.stats.totalProducts,
      activeProducts,
      pendingOrders: dashMetrics.stats.pendingOrders,
      completedOrders: dashMetrics.stats.completedOrders,
      cancelledOrders,
    },
    financials: {
      commissionRate: finance.summary.commissionRate,
      grossRevenue: finance.summary.grossRevenue,
      netEarnings: finance.summary.netEarnings,
      commission: finance.summary.marketplaceCommission,
      pendingSettlements: finance.summary.pendingSettlement,
      paidSettlements: finance.summary.paidSettlement,
      availableBalance: finance.summary.availableBalance,
      refunds: finance.summary.refunds,
    },
    salesSeries: dashMetrics.salesOverview.dailySeries,
    settlementHistory: finance.settlements,
    recentTransactions: finance.transactions.slice(0, 15),
    loginHistory,
    recentActivity,
  };
};

export const getAdminVendorDashboardData = async (vendor) => {
  const vendorId = vendor._id;
  const [orders, products, settlements, loginHistory, recentActivity] =
    await Promise.all([
      Order.find({ vendorId })
        .select(
          "status totalAmount commissionAmount netAmount paymentMethod paymentStatus settlementStatus orderDate createdAt"
        )
        .sort({ orderDate: -1 })
        .lean(),
      Product.find({ vendorId })
        .select("Stock lowStockThreshold isActive Title Price")
        .lean(),
      Settlement.find({ vendorId }).sort({ settlementDate: -1 }).lean(),
      AuthSession.find({ userId: vendorId }).sort({ loginAt: -1 }).limit(25).lean(),
      AuditLog.find({ entityId: String(vendorId), entityType: "vendor" })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
    ]);

  return computeVendorAdminDashboard({
    vendor,
    orders,
    products,
    settlements,
    loginHistory: loginHistory.map((s) => ({ ...s, id: String(s._id) })),
    recentActivity: recentActivity.map((a) => ({ ...a, id: String(a._id) })),
  });
};
