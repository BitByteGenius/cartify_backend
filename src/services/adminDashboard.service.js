import Category from "../models/category.model.js";
import City from "../models/city.model.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import Settlement from "../models/settlement.model.js";
import User from "../models/user.model.js";
import ApiError from "../utils/apiError.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";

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

const formatDayKey = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const resolveAdminDashboardRange = ({
  preset = "30d",
  from,
  to,
  now = new Date(),
} = {}) => {
  const p = String(preset || "30d").toLowerCase();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);

  if (p === "custom" && from && to) {
    const parsedFrom = new Date(from);
    const parsedTo = new Date(to);
    if (!Number.isNaN(parsedFrom.getTime()) && !Number.isNaN(parsedTo.getTime())) {
      const start = startOfDay(parsedFrom);
      const end = endOfDay(parsedTo);
      return start <= end
        ? { preset: "custom", startDate: start, endDate: end }
        : { preset: "custom", startDate: startOfDay(parsedTo), endDate: endOfDay(parsedFrom) };
    }
  }

  if (p === "today") {
    return { preset: "today", startDate: todayStart, endDate: todayEnd };
  }

  if (p === "yesterday") {
    const y = new Date(todayStart);
    y.setDate(y.getDate() - 1);
    return { preset: "yesterday", startDate: startOfDay(y), endDate: endOfDay(y) };
  }

  if (p === "7d") {
    const start = new Date(todayStart);
    start.setDate(start.getDate() - 6);
    return { preset: "7d", startDate: start, endDate: todayEnd };
  }

  if (p === "this_month") {
    return {
      preset: "this_month",
      startDate: new Date(now.getFullYear(), now.getMonth(), 1),
      endDate: todayEnd,
    };
  }

  if (p === "last_month") {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = endOfDay(new Date(now.getFullYear(), now.getMonth(), 0));
    return { preset: "last_month", startDate: start, endDate: end };
  }

  if (p === "this_year") {
    return {
      preset: "this_year",
      startDate: new Date(now.getFullYear(), 0, 1),
      endDate: todayEnd,
    };
  }

  // Default: 30d
  const start = new Date(todayStart);
  start.setDate(start.getDate() - 29);
  return { preset: "30d", startDate: start, endDate: todayEnd };
};

export const computeAdminDashboardData = ({
  orders = [],
  products = [],
  customers = [],
  vendors = [],
  cities = [],
  categories = [],
  settlements = [],
  startDate,
  endDate,
  preset = "30d",
  now = new Date(),
}) => {
  const vendorById = new Map();
  for (const v of vendors) {
    vendorById.set(String(v._id || v.id), v);
  }

  const cityById = new Map();
  for (const c of cities) {
    cityById.set(String(c._id || c.id), c);
  }

  const productById = new Map();
  for (const p of products) {
    productById.set(String(p._id || p.id), p);
  }

  const categoryNameById = new Map();
  for (const cat of categories) {
    categoryNameById.set(String(cat._id || cat.id), cat.name);
  }

  // Build Daily series across active range (max 31 buckets)
  const diffDays = Math.ceil(
    (endOfDay(endDate) - startOfDay(startDate)) / (24 * 60 * 60 * 1000)
  );
  const dailyBucketCount = Math.max(1, Math.min(31, diffDays));
  const dailyMap = new Map();
  const dailySeries = [];
  for (let i = dailyBucketCount - 1; i >= 0; i -= 1) {
    const d = new Date(startOfDay(endDate));
    d.setDate(d.getDate() - i);
    const key = formatDayKey(d);
    const entry = {
      date: key,
      label:
        dailyBucketCount <= 7
          ? DAY_LABELS[d.getDay()]
          : `${d.getDate()}/${d.getMonth() + 1}`,
      revenue: 0,
      commission: 0,
      orders: 0,
    };
    dailyMap.set(key, entry);
    dailySeries.push(entry);
  }

  // Weekly series (last 4 weeks ending on endDate)
  const weeklySeries = [];
  const endDayStart = startOfDay(endDate);
  for (let w = 3; w >= 0; w -= 1) {
    const wEnd = new Date(endDayStart);
    wEnd.setDate(wEnd.getDate() - w * 7);
    const wStart = new Date(wEnd);
    wStart.setDate(wStart.getDate() - 6);
    weeklySeries.push({
      start: startOfDay(wStart),
      end: endOfDay(wEnd),
      date: formatDayKey(wStart),
      label: `W${4 - w}`,
      revenue: 0,
      commission: 0,
      orders: 0,
    });
  }

  // Monthly series (last 6 months relative to now)
  const monthlySeries = [];
  const monthlyMap = new Map();
  for (let m = 5; m >= 0; m -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const entry = {
      date: key,
      label: MONTH_LABELS[d.getMonth()],
      revenue: 0,
      commission: 0,
      orders: 0,
    };
    monthlyMap.set(key, entry);
    monthlySeries.push(entry);
  }

  // Yearly series (last 3 years relative to now)
  const yearlySeries = [];
  const yearlyMap = new Map();
  for (let y = 2; y >= 0; y -= 1) {
    const yearStr = String(now.getFullYear() - y);
    const entry = {
      date: yearStr,
      label: yearStr,
      revenue: 0,
      commission: 0,
      orders: 0,
    };
    yearlyMap.set(yearStr, entry);
    yearlySeries.push(entry);
  }

  const todayStart = startOfDay(now);
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 6);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  let dailyRevenueTotal = 0;
  let weeklyRevenueTotal = 0;
  let monthlyRevenueTotal = 0;
  let yearlyRevenueTotal = 0;

  let totalRevenue = 0;
  let totalOrders = 0;
  let pendingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let returnedOrders = 0;
  let totalCommission = 0;
  let totalVendorEarnings = 0;
  let pendingVendorSettlementsFromOrders = 0;

  const statusBreakdown = {
    newOrders: 0,
    accepted: 0,
    processing: 0,
    readyForDispatch: 0,
    outForDelivery: 0,
    delivered: 0,
    cancelled: 0,
    returned: 0,
  };

  // Track customer order counts (overall for repeat customers & in-range for active customers)
  const customerOrderCountAll = new Map();
  const activeCustomerIdsInRange = new Set();

  // Track city performance
  const cityPerfMap = new Map();
  for (const c of cities) {
    const cid = String(c._id || c.id);
    cityPerfMap.set(cid, {
      cityId: cid,
      cityName: c.name,
      state: c.state || "",
      code: c.code || "",
      isActive: c.isActive !== false,
      vendorCount: 0,
      revenue: 0,
      commission: 0,
      orders: 0,
      completedOrders: 0,
      customerIds: new Set(),
      vendorMetrics: new Map(),
    });
  }

  for (const v of vendors) {
    const cid = v.assignedCity?._id
      ? String(v.assignedCity._id)
      : v.assignedCity
      ? String(v.assignedCity)
      : "";
    if (cid && cityPerfMap.has(cid)) {
      const entry = cityPerfMap.get(cid);
      entry.vendorCount += 1;
      const vid = String(v._id || v.id);
      entry.vendorMetrics.set(vid, {
        vendorId: vid,
        businessName:
          v.vendorProfile?.businessName ||
          `${v.firstName || ""} ${v.lastName || ""}`.trim() ||
          v.email,
        revenue: 0,
        orders: 0,
        completedOrders: 0,
      });
    }
  }

  const productSalesMap = new Map();
  const categorySalesMap = new Map();

  for (const order of orders) {
    const orderDate = new Date(order.orderDate || order.createdAt || now);
    const status = String(order.status || "processing").toLowerCase();
    const amount = Number(order.totalAmount || 0);
    const isExcluded = EXCLUDED_FROM_REVENUE.has(status);
    const uid = order.userId ? String(order.userId) : "";
    const vid = order.vendorId ? String(order.vendorId) : "";
    const cid = order.cityId ? String(order.cityId) : "";

    if (uid) {
      customerOrderCountAll.set(uid, (customerOrderCountAll.get(uid) || 0) + 1);
    }

    const vendorDoc = vid ? vendorById.get(vid) : null;
    const cityDoc = cid ? cityById.get(cid) : null;
    const commissionRate =
      vendorDoc?.vendorProfile?.commissionRate ??
      (cityDoc?.commissionOverride?.enabled
        ? cityDoc.commissionOverride.commissionValue
        : 10);

    const commission =
      order.commissionAmount !== undefined &&
      order.commissionAmount !== null &&
      Number(order.commissionAmount) > 0
        ? Number(order.commissionAmount)
        : (amount * Number(commissionRate)) / 100;

    const net =
      order.netAmount !== undefined && order.netAmount !== null
        ? Number(order.netAmount)
        : Math.max(amount - commission, 0);

    // Roll-up overall pending settlements across unsettled non-cancelled orders
    if (!isExcluded && order.settlementStatus !== "settled") {
      pendingVendorSettlementsFromOrders += net;
    }

    // Time-windowed summary totals & multi-granularity charts
    if (!isExcluded) {
      if (orderDate >= todayStart && orderDate <= endOfDay(now)) {
        dailyRevenueTotal += amount;
      }
      if (orderDate >= weekStart && orderDate <= endOfDay(now)) {
        weeklyRevenueTotal += amount;
      }
      if (orderDate >= monthStart && orderDate <= endOfDay(now)) {
        monthlyRevenueTotal += amount;
      }
      if (orderDate >= yearStart && orderDate <= endOfDay(now)) {
        yearlyRevenueTotal += amount;
      }

      for (const wb of weeklySeries) {
        if (orderDate >= wb.start && orderDate <= wb.end) {
          wb.revenue = round2(wb.revenue + amount);
          wb.commission = round2(wb.commission + commission);
          wb.orders += 1;
          break;
        }
      }

      const mKey = `${orderDate.getFullYear()}-${String(orderDate.getMonth() + 1).padStart(2, "0")}`;
      const mb = monthlyMap.get(mKey);
      if (mb) {
        mb.revenue = round2(mb.revenue + amount);
        mb.commission = round2(mb.commission + commission);
        mb.orders += 1;
      }

      const yKey = String(orderDate.getFullYear());
      const yb = yearlyMap.get(yKey);
      if (yb) {
        yb.revenue = round2(yb.revenue + amount);
        yb.commission = round2(yb.commission + commission);
        yb.orders += 1;
      }
    }

    // Active filter range calculations
    if (orderDate < startDate || orderDate > endDate) {
      continue;
    }

    totalOrders += 1;
    if (uid) activeCustomerIdsInRange.add(uid);

    if (status === "new" || status === "pending") statusBreakdown.newOrders += 1;
    else if (status === "accepted") statusBreakdown.accepted += 1;
    else if (status === "processing") statusBreakdown.processing += 1;
    else if (status === "ready_for_dispatch") statusBreakdown.readyForDispatch += 1;
    else if (status === "out_for_delivery" || status === "shipped") {
      statusBreakdown.outForDelivery += 1;
    } else if (status === "delivered") statusBreakdown.delivered += 1;
    else if (status === "cancelled") statusBreakdown.cancelled += 1;
    else if (status === "returned") statusBreakdown.returned += 1;

    if (PENDING_ORDER_STATUSES.has(status)) pendingOrders += 1;
    if (status === "delivered") completedOrders += 1;
    if (status === "cancelled") cancelledOrders += 1;
    if (status === "returned") returnedOrders += 1;

    if (cid && cityPerfMap.has(cid)) {
      const cEntry = cityPerfMap.get(cid);
      cEntry.orders += 1;
      if (status === "delivered") cEntry.completedOrders += 1;
      if (uid) cEntry.customerIds.add(uid);

      if (vid) {
        if (!cEntry.vendorMetrics.has(vid)) {
          cEntry.vendorMetrics.set(vid, {
            vendorId: vid,
            businessName:
              vendorDoc?.vendorProfile?.businessName ||
              `${vendorDoc?.firstName || ""} ${vendorDoc?.lastName || ""}`.trim() ||
              "Vendor",
            revenue: 0,
            orders: 0,
            completedOrders: 0,
          });
        }
        const vm = cEntry.vendorMetrics.get(vid);
        vm.orders += 1;
        if (status === "delivered") vm.completedOrders += 1;
      }
    }

    if (isExcluded) continue;

    totalRevenue += amount;
    totalCommission += commission;
    totalVendorEarnings += net;

    const dPoint = dailyMap.get(formatDayKey(orderDate));
    if (dPoint) {
      dPoint.revenue = round2(dPoint.revenue + amount);
      dPoint.commission = round2(dPoint.commission + commission);
      dPoint.orders += 1;
    }

    if (cid && cityPerfMap.has(cid)) {
      const cEntry = cityPerfMap.get(cid);
      cEntry.revenue = round2(cEntry.revenue + amount);
      cEntry.commission = round2(cEntry.commission + commission);
      if (vid && cEntry.vendorMetrics.has(vid)) {
        const vm = cEntry.vendorMetrics.get(vid);
        vm.revenue = round2(vm.revenue + amount);
      }
    }

    const lineItems = Array.isArray(order?.items?.items) ? order.items.items : [];
    for (const item of lineItems) {
      const pid = String(item.productId || "");
      const qty = Number(item.quantity || 1);
      const lineRev = Number(item.price || 0) * qty;
      const prodDoc = productById.get(pid);
      const title = item.title || prodDoc?.Title || "Product";

      if (pid || title) {
        const key = pid || title;
        const pEntry = productSalesMap.get(key) || {
          productId: pid,
          title,
          thumbnail: item.image || prodDoc?.Thumbnail || "",
          unitsSold: 0,
          revenue: 0,
          stock: prodDoc?.Stock ?? null,
        };
        pEntry.unitsSold += qty;
        pEntry.revenue = round2(pEntry.revenue + lineRev);
        productSalesMap.set(key, pEntry);
      }

      const catId = String(prodDoc?.CategoryId || "uncategorized");
      const catName =
        categoryNameById.get(catId) ||
        (catId === "uncategorized" ? "Other" : catId);
      const catEntry = categorySalesMap.get(catId) || {
        categoryId: catId,
        categoryName: catName,
        unitsSold: 0,
        revenue: 0,
      };
      catEntry.unitsSold += qty;
      catEntry.revenue = round2(catEntry.revenue + lineRev);
      categorySalesMap.set(catId, catEntry);
    }
  }

  // Settlement processing amounts
  let processingSettlements = 0;
  let paidSettlements = 0;
  for (const s of settlements) {
    const sStatus = String(s.status || "").toLowerCase();
    const sAmt = Number(s.amount || 0);
    if (sStatus === "pending" || sStatus === "processing") {
      processingSettlements += sAmt;
    } else if (sStatus === "paid") {
      paidSettlements += sAmt;
    }
  }

  // Product stock summary (read-only analytics)
  const totalProducts = products.length;
  const activeProducts = products.filter((p) => p.isActive !== false).length;
  const lowStockList = [];
  const outOfStockList = [];

  for (const p of products) {
    const stock = Number(p.Stock ?? 0);
    const threshold = Number(p.lowStockThreshold ?? 10);
    const cName = p.cityId ? cityById.get(String(p.cityId))?.name || "" : "";
    const vDoc = p.vendorId ? vendorById.get(String(p.vendorId)) : null;
    const vName =
      vDoc?.vendorProfile?.businessName ||
      `${vDoc?.firstName || ""} ${vDoc?.lastName || ""}`.trim() ||
      "";

    if (stock <= 0) {
      outOfStockList.push({
        productId: String(p._id || p.id),
        title: p.Title,
        sku: p.SKU || "",
        stock,
        threshold,
        cityName: cName,
        vendorName: vName,
      });
    } else if (stock <= threshold) {
      lowStockList.push({
        productId: String(p._id || p.id),
        title: p.Title,
        sku: p.SKU || "",
        stock,
        threshold,
        cityName: cName,
        vendorName: vName,
      });
    }
  }

  // Customer Analytics
  const totalCustomers = customers.length;
  let newCustomers = 0;
  for (const cust of customers) {
    const createdAt = cust.createdAt ? new Date(cust.createdAt) : null;
    if (createdAt && createdAt >= startDate && createdAt <= endDate) {
      newCustomers += 1;
    }
  }
  let repeatCustomers = 0;
  for (const count of customerOrderCountAll.values()) {
    if (count >= 2) repeatCustomers += 1;
  }

  const cityPerformance = Array.from(cityPerfMap.values())
    .map((c) => {
      const vendorsList = Array.from(c.vendorMetrics.values()).sort(
        (a, b) => b.revenue - a.revenue
      );
      return {
        cityId: c.cityId,
        cityName: c.cityName,
        state: c.state,
        code: c.code,
        isActive: c.isActive,
        vendorCount: c.vendorCount,
        revenue: round2(c.revenue),
        commission: round2(c.commission),
        orders: c.orders,
        completedOrders: c.completedOrders,
        customers: c.customerIds.size,
        fulfillmentRate:
          c.orders > 0 ? round2((c.completedOrders / c.orders) * 100) : 0,
        topVendorName: vendorsList[0]?.businessName || "Unassigned",
        vendors: vendorsList,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.orders - a.orders);

  const bestSellingProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.revenue - a.revenue || b.unitsSold - a.unitsSold)
    .slice(0, 8);

  const totalCategoryRevenue = Array.from(categorySalesMap.values()).reduce(
    (sum, c) => sum + c.revenue,
    0
  );
  const popularCategories = Array.from(categorySalesMap.values())
    .map((c) => ({
      ...c,
      percentage:
        totalCategoryRevenue > 0
          ? round2((c.revenue / totalCategoryRevenue) * 100)
          : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const totalActiveCities = cities.filter((c) => c.isActive !== false).length;
  const validOrders = Math.max(totalOrders - cancelledOrders - returnedOrders, 0);

  return {
    range: {
      preset,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    },
    kpis: {
      totalRevenue: round2(totalRevenue),
      totalOrders,
      totalCustomers,
      totalVendors: vendors.length,
      totalActiveCities,
      totalCities: cities.length,
      totalProducts,
      activeProducts,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      returnedOrders,
      totalMarketplaceCommission: round2(totalCommission),
      vendorEarnings: round2(totalVendorEarnings),
      pendingSettlements: round2(
        Math.max(pendingVendorSettlementsFromOrders, 0) + processingSettlements
      ),
      paidSettlements: round2(paidSettlements),
    },
    revenueAnalytics: {
      dailyRevenue: round2(dailyRevenueTotal),
      weeklyRevenue: round2(weeklyRevenueTotal),
      monthlyRevenue: round2(monthlyRevenueTotal),
      yearlyRevenue: round2(yearlyRevenueTotal),
      dailySeries,
      weeklySeries: weeklySeries.map(({ date, label, revenue, commission, orders: c }) => ({
        date,
        label,
        revenue,
        commission,
        orders: c,
      })),
      monthlySeries,
      yearlySeries,
    },
    orderAnalytics: {
      totalOrders,
      successfulOrders: completedOrders,
      pendingOrders,
      cancelledOrders,
      returnedOrders,
      averageOrderValue: validOrders > 0 ? round2(totalRevenue / validOrders) : 0,
      fulfillmentRate:
        totalOrders > 0 ? round2((completedOrders / totalOrders) * 100) : 0,
      cancellationRate:
        totalOrders > 0
          ? round2(((cancelledOrders + returnedOrders) / totalOrders) * 100)
          : 0,
      breakdown: statusBreakdown,
    },
    customerAnalytics: {
      totalCustomers,
      newCustomers,
      activeCustomers: activeCustomerIdsInRange.size,
      repeatCustomers,
    },
    cityPerformance,
    productAnalytics: {
      totalProducts,
      activeProducts,
      lowStockCount: lowStockList.length,
      outOfStockCount: outOfStockList.length,
      bestSellingProducts,
      lowStockProducts: lowStockList.slice(0, 8),
      outOfStockProducts: outOfStockList.slice(0, 8),
      popularCategories,
    },
  };
};

export const getAdminDashboardData = async ({
  adminUser,
  preset = "30d",
  from,
  to,
  cityId,
}) => {
  const now = new Date();
  const { preset: resolvedPreset, startDate, endDate } =
    resolveAdminDashboardRange({ preset, from, to, now });

  const adminRole = adminUser?.adminProfile?.adminRole || "super_admin";
  const assignedCityIds = Array.isArray(adminUser?.adminProfile?.assignedCityIds)
    ? adminUser.adminProfile.assignedCityIds.map(String)
    : [];
  const isCityScopedAdmin =
    adminRole !== "super_admin" && assignedCityIds.length > 0;

  let scopedCityIds = null;
  if (cityId && String(cityId).trim()) {
    const requested = String(cityId).trim();
    if (isCityScopedAdmin && !assignedCityIds.includes(requested)) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "You do not have access to this city's analytics."
      );
    }
    scopedCityIds = [requested];
  } else if (isCityScopedAdmin) {
    scopedCityIds = assignedCityIds;
  }

  const cityFilter = scopedCityIds ? { _id: { $in: scopedCityIds } } : {};
  const cityIdScopeFilter = scopedCityIds
    ? { cityId: { $in: scopedCityIds } }
    : {};
  const vendorCityFilter = scopedCityIds
    ? { assignedCity: { $in: scopedCityIds } }
    : {};

  // Query orders spanning at least 3 years for yearly/monthly series
  const threeYearsAgo = new Date(now.getFullYear() - 2, 0, 1);
  const orderQueryStart = startDate < threeYearsAgo ? startDate : threeYearsAgo;

  const [orders, products, customers, vendors, cities, allAvailableCities, categories, settlements] =
    await Promise.all([
      Order.find({
        ...cityIdScopeFilter,
        orderDate: { $gte: orderQueryStart, $lte: endDate },
      })
        .select(
          "userId vendorId cityId status totalAmount commissionAmount netAmount paymentStatus settlementStatus orderDate createdAt items"
        )
        .lean(),
      Product.find(cityIdScopeFilter)
        .select("Title SKU Stock lowStockThreshold CategoryId isActive vendorId cityId Thumbnail")
        .lean(),
      User.find({ role: "user" })
        .select("createdAt isActive isBlocked")
        .lean(),
      User.find({ role: "vendor", ...vendorCityFilter })
        .select("firstName lastName email assignedCity vendorProfile isActive")
        .lean(),
      City.find(cityFilter)
        .select("name state code isActive commissionOverride")
        .sort({ name: 1 })
        .lean(),
      City.find(isCityScopedAdmin ? { _id: { $in: assignedCityIds } } : {})
        .select("name state code isActive")
        .sort({ name: 1 })
        .lean(),
      Category.find().select("name").lean(),
      Settlement.find(cityIdScopeFilter)
        .select("amount status vendorId cityId")
        .lean(),
    ]);

  const dashboard = computeAdminDashboardData({
    orders,
    products,
    customers,
    vendors,
    cities,
    categories,
    settlements,
    startDate,
    endDate,
    preset: resolvedPreset,
    now,
  });

  return {
    ...dashboard,
    filters: {
      cityId: cityId || null,
      availableCities: allAvailableCities.map((c) => ({
        id: String(c._id),
        name: c.name,
        code: c.code || "",
        isActive: c.isActive !== false,
      })),
    },
  };
};
