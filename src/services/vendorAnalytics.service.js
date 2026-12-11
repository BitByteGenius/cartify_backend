import Category from "../models/category.model.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";

const EXCLUDED_FROM_REVENUE = new Set(["cancelled", "returned"]);
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

const dayKey = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const resolveAnalyticsRange = ({
  preset = "7d",
  from,
  to,
  now = new Date(),
} = {}) => {
  const p = String(preset || "7d").toLowerCase();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);

  if (p === "custom" && from && to) {
    const start = startOfDay(new Date(from));
    const end = endOfDay(new Date(to));
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      return { startDate: start <= end ? start : end, endDate: end >= start ? end : start };
    }
  }

  if (p === "today") {
    return { startDate: todayStart, endDate: todayEnd };
  }
  if (p === "yesterday") {
    const y = new Date(todayStart);
    y.setDate(y.getDate() - 1);
    return { startDate: startOfDay(y), endDate: endOfDay(y) };
  }
  if (p === "30d") {
    const start = new Date(todayStart);
    start.setDate(start.getDate() - 29);
    return { startDate: start, endDate: todayEnd };
  }
  if (p === "this_month") {
    return {
      startDate: new Date(now.getFullYear(), now.getMonth(), 1),
      endDate: todayEnd,
    };
  }

  // Default: 7d
  const start = new Date(todayStart);
  start.setDate(start.getDate() - 6);
  return { startDate: start, endDate: todayEnd };
};

export const computeVendorAnalytics = ({
  orders = [],
  products = [],
  categories = [],
  startDate,
  endDate,
  now = new Date(),
}) => {
  const productById = new Map();
  for (const p of products) {
    productById.set(String(p._id || p.id), p);
  }

  const categoryNameById = new Map();
  for (const c of categories) {
    categoryNameById.set(String(c._id || c.id), c.name);
  }

  // Build Daily series across range (capped to max 31 buckets for readability)
  const rangeDays = Math.max(
    1,
    Math.min(
      31,
      Math.ceil((endOfDay(endDate) - startOfDay(startDate)) / (24 * 60 * 60 * 1000))
    )
  );
  const dailyMap = new Map();
  const dailyChart = [];
  for (let i = rangeDays - 1; i >= 0; i -= 1) {
    const d = new Date(startOfDay(endDate));
    d.setDate(d.getDate() - i);
    const key = dayKey(d);
    const point = {
      date: key,
      label: rangeDays <= 7 ? DAY_LABELS[d.getDay()] : `${d.getDate()}/${d.getMonth() + 1}`,
      revenue: 0,
      orders: 0,
    };
    dailyMap.set(key, point);
    dailyChart.push(point);
  }

  // Weekly buckets (last 4 weeks relative to endDate)
  const weeklyChart = [];
  const endDayStart = startOfDay(endDate);
  for (let w = 3; w >= 0; w -= 1) {
    const wEnd = new Date(endDayStart);
    wEnd.setDate(wEnd.getDate() - w * 7);
    const wStart = new Date(wEnd);
    wStart.setDate(wStart.getDate() - 6);
    weeklyChart.push({
      start: startOfDay(wStart),
      end: endOfDay(wEnd),
      date: dayKey(wStart),
      label: `W${4 - w}`,
      revenue: 0,
      orders: 0,
    });
  }

  // Monthly buckets (last 6 months relative to now)
  const monthlyChart = [];
  const monthlyMap = new Map();
  for (let m = 5; m >= 0; m -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const point = {
      date: key,
      label: MONTH_LABELS[d.getMonth()],
      revenue: 0,
      orders: 0,
    };
    monthlyMap.set(key, point);
    monthlyChart.push(point);
  }

  let totalOrders = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;
  let returnedOrders = 0;
  let pendingOrders = 0;
  let totalRevenue = 0;

  const productPerf = new Map();
  const categoryPerf = new Map();

  for (const order of orders) {
    const orderDate = new Date(order.orderDate || order.createdAt || now);
    const status = String(order.status || "processing").toLowerCase();
    const amount = Number(order.totalAmount || 0);
    const isExcluded = EXCLUDED_FROM_REVENUE.has(status);

    // Update weekly & monthly series from all matching vendor orders
    if (!isExcluded) {
      for (const wb of weeklyChart) {
        if (orderDate >= wb.start && orderDate <= wb.end) {
          wb.revenue = round2(wb.revenue + amount);
          wb.orders += 1;
          break;
        }
      }
      const mKey = `${orderDate.getFullYear()}-${String(orderDate.getMonth() + 1).padStart(2, "0")}`;
      const mb = monthlyMap.get(mKey);
      if (mb) {
        mb.revenue = round2(mb.revenue + amount);
        mb.orders += 1;
      }
    }

    // Filter to active range for KPI / Best-Selling / Category / Daily Chart
    if (orderDate < startDate || orderDate > endDate) {
      continue;
    }

    totalOrders += 1;
    if (status === "delivered") deliveredOrders += 1;
    else if (status === "cancelled") cancelledOrders += 1;
    else if (status === "returned") returnedOrders += 1;
    else pendingOrders += 1;

    if (isExcluded) continue;

    totalRevenue += amount;

    const dPoint = dailyMap.get(dayKey(orderDate));
    if (dPoint) {
      dPoint.revenue = round2(dPoint.revenue + amount);
      dPoint.orders += 1;
    }

    const lineItems = Array.isArray(order?.items?.items) ? order.items.items : [];
    for (const item of lineItems) {
      const pid = String(item.productId || "");
      const qty = Number(item.quantity || 1);
      const lineRev = Number(item.price || 0) * qty;
      const productDoc = productById.get(pid);
      const title = item.title || productDoc?.Title || "Product";

      if (pid || title) {
        const key = pid || title;
        const current = productPerf.get(key) || {
          productId: pid,
          title,
          unitsSold: 0,
          revenue: 0,
        };
        current.unitsSold += qty;
        current.revenue = round2(current.revenue + lineRev);
        productPerf.set(key, current);
      }

      const catId = String(productDoc?.CategoryId || "uncategorized");
      const catName =
        categoryNameById.get(catId) ||
        (catId === "uncategorized" ? "Other" : catId);
      const catEntry = categoryPerf.get(catId) || {
        categoryId: catId,
        categoryName: catName,
        unitsSold: 0,
        revenue: 0,
      };
      catEntry.unitsSold += qty;
      catEntry.revenue = round2(catEntry.revenue + lineRev);
      categoryPerf.set(catId, catEntry);
    }
  }

  const bestSellingProducts = Array.from(productPerf.values())
    .sort((a, b) => b.revenue - a.revenue || b.unitsSold - a.unitsSold)
    .slice(0, 8);

  const totalCatRevenue = Array.from(categoryPerf.values()).reduce(
    (sum, c) => sum + c.revenue,
    0
  );
  const categorySales = Array.from(categoryPerf.values())
    .map((c) => ({
      ...c,
      percentage:
        totalCatRevenue > 0 ? round2((c.revenue / totalCatRevenue) * 100) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const validOrderCount = Math.max(
    totalOrders - cancelledOrders - returnedOrders,
    0
  );

  return {
    range: {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    },
    totalRevenue: round2(totalRevenue),
    dailySalesChart: dailyChart,
    weeklyRevenueChart: weeklyChart.map(({ date, label, revenue, orders: c }) => ({
      date,
      label,
      revenue,
      orders: c,
    })),
    monthlyRevenueChart: monthlyChart,
    orderPerformance: {
      totalOrders,
      deliveredOrders,
      pendingOrders,
      cancelledOrders,
      returnedOrders,
      fulfillmentRate:
        totalOrders > 0 ? round2((deliveredOrders / totalOrders) * 100) : 0,
      cancellationRate:
        totalOrders > 0
          ? round2(((cancelledOrders + returnedOrders) / totalOrders) * 100)
          : 0,
      averageOrderValue:
        validOrderCount > 0 ? round2(totalRevenue / validOrderCount) : 0,
    },
    bestSellingProducts,
    categorySales,
  };
};

export const getVendorAnalyticsData = async ({
  vendor,
  cityId,
  preset = "7d",
  from,
  to,
}) => {
  const now = new Date();
  const { startDate, endDate } = resolveAnalyticsRange({
    preset,
    from,
    to,
    now,
  });

  // Query orders spanning at least 6 months so monthly chart always has full data
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const queryStart = startDate < sixMonthsAgo ? startDate : sixMonthsAgo;

  const [orders, products, categories] = await Promise.all([
    Order.find({
      vendorId: vendor._id,
      cityId,
      orderDate: { $gte: queryStart, $lte: endDate },
    })
      .select("status totalAmount items orderDate createdAt")
      .lean(),
    Product.find({ vendorId: vendor._id, cityId })
      .select("Title CategoryId")
      .lean(),
    Category.find({ isActive: true }).select("name").lean(),
  ]);

  return computeVendorAnalytics({
    orders,
    products,
    categories,
    startDate,
    endDate,
    now,
  });
};
