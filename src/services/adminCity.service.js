import Category from "../models/category.model.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import User from "../models/user.model.js";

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
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const formatDayKey = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

export const computeCityDashboardMetrics = ({
  city,
  vendors = [],
  orders = [],
  products = [],
  categories = [],
  now = new Date(),
}) => {
  const todayStart = startOfDay(now);
  const seriesMap = new Map();
  const salesSeries = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(todayStart);
    d.setDate(d.getDate() - i);
    const key = formatDayKey(d);
    const entry = {
      date: key,
      label: `${d.getDate()}/${d.getMonth() + 1}`,
      revenue: 0,
      orders: 0,
    };
    seriesMap.set(key, entry);
    salesSeries.push(entry);
  }

  const productById = new Map();
  for (const p of products) {
    productById.set(String(p._id || p.id), p);
  }

  const categoryNameById = new Map();
  for (const c of categories) {
    categoryNameById.set(String(c._id || c.id), c.name);
  }

  const vendorPerfMap = new Map();
  for (const v of vendors) {
    const vid = String(v._id || v.id);
    vendorPerfMap.set(vid, {
      id: vid,
      firstName: v.firstName || "",
      lastName: v.lastName || "",
      fullName: `${v.firstName || ""} ${v.lastName || ""}`.trim(),
      businessName: v.vendorProfile?.businessName || "",
      email: v.email || "",
      phoneNumber: v.phoneNumber || "",
      accountStatus: v.vendorProfile?.accountStatus || "active",
      isActive: v.isActive !== false,
      commissionRate: v.vendorProfile?.commissionRate ?? 10,
      revenue: 0,
      orders: 0,
      completedOrders: 0,
      productCount: 0,
    });
  }

  let inStockProducts = 0;
  let lowStockProducts = 0;
  let outOfStockProducts = 0;
  let activeProducts = 0;

  for (const p of products) {
    if (p.isActive !== false) activeProducts += 1;
    const stock = Number(p.Stock ?? 0);
    const threshold = Number(p.lowStockThreshold ?? 10);
    if (stock <= 0) {
      outOfStockProducts += 1;
    } else if (stock <= threshold) {
      lowStockProducts += 1;
      inStockProducts += 1;
    } else {
      inStockProducts += 1;
    }

    const vid = p.vendorId ? String(p.vendorId) : "";
    if (vid && vendorPerfMap.has(vid)) {
      vendorPerfMap.get(vid).productCount += 1;
    }
  }

  let totalRevenue = 0;
  let pendingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  const customerIds = new Set();
  const productSalesMap = new Map();

  for (const order of orders) {
    const status = String(order.status || "processing").toLowerCase();
    const amount = Number(order.totalAmount || 0);
    const orderDate = new Date(order.orderDate || order.createdAt || now);
    const uid = order.userId ? String(order.userId) : "";
    const vid = order.vendorId ? String(order.vendorId) : "";

    if (uid) customerIds.add(uid);
    if (PENDING_ORDER_STATUSES.has(status)) pendingOrders += 1;
    if (status === "delivered") completedOrders += 1;
    if (status === "cancelled") cancelledOrders += 1;

    if (vid && vendorPerfMap.has(vid)) {
      const vm = vendorPerfMap.get(vid);
      vm.orders += 1;
      if (status === "delivered") vm.completedOrders += 1;
      if (!EXCLUDED_FROM_REVENUE.has(status)) {
        vm.revenue = round2(vm.revenue + amount);
      }
    }

    if (EXCLUDED_FROM_REVENUE.has(status)) continue;

    totalRevenue += amount;
    const dayEntry = seriesMap.get(formatDayKey(orderDate));
    if (dayEntry) {
      dayEntry.revenue = round2(dayEntry.revenue + amount);
      dayEntry.orders += 1;
    }

    const lineItems = Array.isArray(order?.items?.items) ? order.items.items : [];
    for (const item of lineItems) {
      const pid = String(item.productId || "");
      const qty = Number(item.quantity || 1);
      const lineRev = Number(item.price || 0) * qty;
      const prodDoc = productById.get(pid);
      const title = item.title || prodDoc?.Title || "Product";
      if (!pid && !title) continue;

      const key = pid || title;
      const entry = productSalesMap.get(key) || {
        productId: pid,
        title,
        categoryName:
          categoryNameById.get(String(prodDoc?.CategoryId || "")) || "Other",
        unitsSold: 0,
        revenue: 0,
        stock: prodDoc?.Stock ?? 0,
      };
      entry.unitsSold += qty;
      entry.revenue = round2(entry.revenue + lineRev);
      productSalesMap.set(key, entry);
    }
  }

  const bestSellingProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.revenue - a.revenue || b.unitsSold - a.unitsSold)
    .slice(0, 8);

  const cityJson =
    typeof city?.toJSON === "function" ? city.toJSON() : { ...city };
  cityJson.id = String(cityJson.id || cityJson._id || "");

  return {
    city: cityJson,
    vendors: Array.from(vendorPerfMap.values()).sort(
      (a, b) => b.revenue - a.revenue
    ),
    kpis: {
      totalRevenue: round2(totalRevenue),
      totalOrders: orders.length,
      totalCustomers: customerIds.size,
      totalProducts: products.length,
      activeProducts,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      vendorCount: vendors.length,
    },
    salesAnalytics: salesSeries,
    bestSellingProducts,
    inventoryStatus: {
      totalProducts: products.length,
      activeProducts,
      inStockProducts,
      lowStockProducts,
      outOfStockProducts,
    },
  };
};

export const getAdminCityDashboardData = async (city) => {
  const cityId = city._id;
  const [vendors, orders, products, categories] = await Promise.all([
    User.find({ role: "vendor", assignedCity: cityId })
      .select("firstName lastName email phoneNumber isActive vendorProfile")
      .lean(),
    Order.find({ cityId })
      .select("userId vendorId status totalAmount orderDate createdAt items")
      .lean(),
    Product.find({ cityId })
      .select("Title Stock lowStockThreshold isActive CategoryId vendorId")
      .lean(),
    Category.find().select("name").lean(),
  ]);

  return computeCityDashboardMetrics({
    city,
    vendors,
    orders,
    products,
    categories,
  });
};
