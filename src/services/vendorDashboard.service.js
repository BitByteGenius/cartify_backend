import Order from "../models/order.model.js";
import Product from "../models/product.model.js";

const PENDING_ORDER_STATUSES = new Set([
  "new",
  "pending",
  "accepted",
  "processing",
  "ready_for_dispatch",
  "shipped",
  "out_for_delivery",
]);

const EXCLUDED_FROM_REVENUE = new Set(["cancelled", "returned"]);

const roundCurrency = (value) => Math.round((Number(value) || 0) * 100) / 100;

const startOfDay = (date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const formatDayKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const computeDashboardMetrics = ({
  orders = [],
  products = [],
  commissionRate = 10,
  now = new Date(),
}) => {
  const todayStart = startOfDay(now);
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  const totalProducts = products.length;
  let lowStockProducts = 0;
  let outOfStockProducts = 0;

  for (const product of products) {
    const stock = Number(product.Stock ?? product.stock ?? 0);
    const threshold = Number(product.lowStockThreshold ?? 10);
    if (stock <= 0) {
      outOfStockProducts += 1;
      lowStockProducts += 1;
    } else if (stock <= threshold) {
      lowStockProducts += 1;
    }
  }

  let todayRevenue = 0;
  let todayOrders = 0;
  const totalOrders = orders.length;
  let pendingOrders = 0;
  let completedOrders = 0;

  let dailySales = 0;
  let weeklySales = 0;
  let monthlySales = 0;
  let yearlySales = 0;

  const orderOverview = {
    newOrders: 0,
    accepted: 0,
    processing: 0,
    readyForDispatch: 0,
    outForDelivery: 0,
    delivered: 0,
    cancelled: 0,
    returned: 0,
  };

  let totalRevenue = 0;
  let totalCommission = 0;
  let totalNetEarnings = 0;
  let pendingPayments = 0;
  let availableBalance = 0;

  // Build 7-day rolling series map
  const seriesMap = new Map();
  const dailySeries = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(todayStart);
    d.setDate(d.getDate() - i);
    const key = formatDayKey(d);
    const entry = {
      date: key,
      label: DAY_LABELS[d.getDay()],
      revenue: 0,
      orders: 0,
    };
    seriesMap.set(key, entry);
    dailySeries.push(entry);
  }

  for (const order of orders) {
    const status = String(order.status || "processing").toLowerCase();
    const amount = Number(order.totalAmount || 0);
    const orderDate = new Date(order.orderDate || order.createdAt || now);

    // Order Overview counts
    if (status === "new" || status === "pending") orderOverview.newOrders += 1;
    else if (status === "accepted") orderOverview.accepted += 1;
    else if (status === "processing") orderOverview.processing += 1;
    else if (status === "ready_for_dispatch") orderOverview.readyForDispatch += 1;
    else if (status === "out_for_delivery" || status === "shipped") {
      orderOverview.outForDelivery += 1;
    } else if (status === "delivered") {
      orderOverview.delivered += 1;
    } else if (status === "cancelled") {
      orderOverview.cancelled += 1;
    } else if (status === "returned") {
      orderOverview.returned += 1;
    }

    if (PENDING_ORDER_STATUSES.has(status)) {
      pendingOrders += 1;
    }
    if (status === "delivered") {
      completedOrders += 1;
    }

    if (orderDate >= todayStart) {
      todayOrders += 1;
    }

    if (!EXCLUDED_FROM_REVENUE.has(status)) {
      totalRevenue += amount;

      const commission =
        order.commissionAmount !== undefined &&
        order.commissionAmount !== null &&
        Number(order.commissionAmount) > 0
          ? Number(order.commissionAmount)
          : (amount * Number(commissionRate)) / 100;

      const net =
        order.netAmount !== undefined && order.netAmount !== null
          ? Number(order.netAmount)
          : amount - commission;

      totalCommission += commission;
      totalNetEarnings += net;

      if (status === "delivered") {
        if (order.settlementStatus !== "settled") {
          availableBalance += net;
        }
      } else {
        pendingPayments += net;
      }

      if (orderDate >= todayStart) {
        todayRevenue += amount;
        dailySales += amount;
      }
      if (orderDate >= weekStart) {
        weeklySales += amount;
      }
      if (orderDate >= monthStart) {
        monthlySales += amount;
      }
      if (orderDate >= yearStart) {
        yearlySales += amount;
      }

      const dayEntry = seriesMap.get(formatDayKey(orderDate));
      if (dayEntry) {
        dayEntry.revenue = roundCurrency(dayEntry.revenue + amount);
        dayEntry.orders += 1;
      }
    }
  }

  return {
    stats: {
      todayRevenue: roundCurrency(todayRevenue),
      todayOrders,
      totalOrders,
      pendingOrders,
      completedOrders,
      totalProducts,
      lowStockProducts,
      outOfStockProducts,
    },
    salesOverview: {
      daily: roundCurrency(dailySales),
      weekly: roundCurrency(weeklySales),
      monthly: roundCurrency(monthlySales),
      yearly: roundCurrency(yearlySales),
      dailySeries,
    },
    orderOverview,
    revenueAnalytics: {
      commissionRate: Number(commissionRate) || 0,
      totalRevenue: roundCurrency(totalRevenue),
      commissionAmount: roundCurrency(totalCommission),
      netEarnings: roundCurrency(totalNetEarnings),
      pendingPayments: roundCurrency(pendingPayments),
      availableBalance: roundCurrency(availableBalance),
    },
  };
};

export const getVendorDashboardData = async ({ vendor, cityId }) => {
  const scope = { vendorId: vendor._id, cityId };

  const [orders, products] = await Promise.all([
    Order.find(scope)
      .select(
        "status totalAmount commissionAmount netAmount paymentStatus settlementStatus orderDate createdAt"
      )
      .lean(),
    Product.find(scope).select("Stock lowStockThreshold isActive").lean(),
  ]);

  const commissionRate = vendor.vendorProfile?.commissionRate ?? 10;
  const metrics = computeDashboardMetrics({
    orders,
    products,
    commissionRate,
  });

  return {
    city: vendor.assignedCity
      ? {
          id: String(vendor.assignedCity._id),
          name: vendor.assignedCity.name,
          state: vendor.assignedCity.state || "",
          code: vendor.assignedCity.code || "",
        }
      : null,
    ...metrics,
  };
};
