import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  resolveAdminDashboardRange,
  computeAdminDashboardData,
} = await import("../src/services/adminDashboard.service.js");

let server;
let baseUrl;

const request = async (method, path, headers = {}) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
  const body = await res.json();
  return { status: res.status, body };
};

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("GET /api/admin/dashboard rejects unauthenticated requests with 401", async () => {
  const res = await request("GET", "/api/admin/dashboard");
  assert.equal(res.status, 401);
  assert.equal(res.body.success, false);
});

test("resolveAdminDashboardRange handles all date filter presets", () => {
  const fixedNow = new Date(2026, 11, 12, 14, 30, 0); // Dec 12, 2026

  const today = resolveAdminDashboardRange({ preset: "today", now: fixedNow });
  assert.equal(today.preset, "today");
  assert.equal(today.startDate.getDate(), 12);
  assert.equal(today.endDate.getDate(), 12);

  const yesterday = resolveAdminDashboardRange({
    preset: "yesterday",
    now: fixedNow,
  });
  assert.equal(yesterday.preset, "yesterday");
  assert.equal(yesterday.startDate.getDate(), 11);

  const last7 = resolveAdminDashboardRange({ preset: "7d", now: fixedNow });
  assert.equal(last7.startDate.getDate(), 6);

  const thisMonth = resolveAdminDashboardRange({
    preset: "this_month",
    now: fixedNow,
  });
  assert.equal(thisMonth.startDate.getMonth(), 11);
  assert.equal(thisMonth.startDate.getDate(), 1);

  const lastMonth = resolveAdminDashboardRange({
    preset: "last_month",
    now: fixedNow,
  });
  assert.equal(lastMonth.startDate.getMonth(), 10);
  assert.equal(lastMonth.endDate.getDate(), 30);

  const thisYear = resolveAdminDashboardRange({
    preset: "this_year",
    now: fixedNow,
  });
  assert.equal(thisYear.startDate.getMonth(), 0);
  assert.equal(thisYear.startDate.getDate(), 1);

  const custom = resolveAdminDashboardRange({
    preset: "custom",
    from: "2026-12-01",
    to: "2026-12-10",
    now: fixedNow,
  });
  assert.equal(custom.preset, "custom");
  assert.equal(custom.startDate.getDate(), 1);
  assert.equal(custom.endDate.getDate(), 10);
});

test("computeAdminDashboardData aggregates multi-vendor city KPIs, customers, revenue, and products", () => {
  const now = new Date(2026, 11, 12, 12, 0, 0);
  const startDate = new Date(2026, 11, 1, 0, 0, 0);
  const endDate = new Date(2026, 11, 12, 23, 59, 59, 999);

  const cities = [
    { _id: "city-patna", name: "Patna", state: "Bihar", code: "PAT", isActive: true },
    { _id: "city-delhi", name: "Delhi", state: "Delhi", code: "DEL", isActive: true },
  ];

  const vendors = [
    {
      _id: "vendor-1",
      firstName: "Aarav",
      lastName: "Kumar",
      email: "v1@cartify.com",
      assignedCity: "city-patna",
      vendorProfile: { businessName: "Patna Greens", commissionRate: 10 },
    },
    {
      _id: "vendor-2",
      firstName: "Meera",
      lastName: "Singh",
      email: "v2@cartify.com",
      assignedCity: "city-patna",
      vendorProfile: { businessName: "Patna Organics", commissionRate: 15 },
    },
    {
      _id: "vendor-3",
      firstName: "Kabir",
      lastName: "Verma",
      email: "v3@cartify.com",
      assignedCity: "city-delhi",
      vendorProfile: { businessName: "Delhi Fresh", commissionRate: 10 },
    },
  ];

  const customers = [
    { _id: "cust-1", createdAt: new Date(2026, 11, 5) },
    { _id: "cust-2", createdAt: new Date(2026, 10, 1) },
    { _id: "cust-3", createdAt: new Date(2026, 11, 10) },
  ];

  const categories = [
    { _id: "cat-veg", name: "Organic Vegetables" },
    { _id: "cat-fruit", name: "Fresh Fruits" },
  ];

  const products = [
    {
      _id: "prod-1",
      Title: "Organic Spinach",
      SKU: "ORG-1",
      Stock: 4,
      lowStockThreshold: 10,
      CategoryId: "cat-veg",
      isActive: true,
      cityId: "city-patna",
      vendorId: "vendor-1",
    },
    {
      _id: "prod-2",
      Title: "Honeycrisp Apples",
      SKU: "FRT-2",
      Stock: 0,
      lowStockThreshold: 5,
      CategoryId: "cat-fruit",
      isActive: true,
      cityId: "city-delhi",
      vendorId: "vendor-3",
    },
  ];

  const orders = [
    {
      _id: "ord-1",
      userId: "cust-1",
      vendorId: "vendor-1",
      cityId: "city-patna",
      status: "delivered",
      totalAmount: 1000,
      settlementStatus: "pending",
      orderDate: new Date(2026, 11, 12, 9, 0, 0),
      items: {
        items: [{ productId: "prod-1", title: "Organic Spinach", price: 500, quantity: 2 }],
      },
    },
    {
      _id: "ord-2",
      userId: "cust-1",
      vendorId: "vendor-2",
      cityId: "city-patna",
      status: "processing",
      totalAmount: 500,
      settlementStatus: "pending",
      orderDate: new Date(2026, 11, 11, 15, 0, 0),
      items: {
        items: [{ productId: "prod-1", title: "Organic Spinach", price: 500, quantity: 1 }],
      },
    },
    {
      _id: "ord-3",
      userId: "cust-2",
      vendorId: "vendor-3",
      cityId: "city-delhi",
      status: "cancelled",
      totalAmount: 300,
      settlementStatus: "pending",
      orderDate: new Date(2026, 11, 10, 12, 0, 0),
      items: {
        items: [{ productId: "prod-2", title: "Honeycrisp Apples", price: 300, quantity: 1 }],
      },
    },
  ];

  const settlements = [
    { _id: "set-1", amount: 200, status: "processing" },
    { _id: "set-2", amount: 800, status: "paid" },
  ];

  const data = computeAdminDashboardData({
    orders,
    products,
    customers,
    vendors,
    cities,
    categories,
    settlements,
    startDate,
    endDate,
    preset: "this_month",
    now,
  });

  // KPI checks
  assert.equal(data.kpis.totalRevenue, 1500);
  assert.equal(data.kpis.totalOrders, 3);
  assert.equal(data.kpis.totalCustomers, 3);
  assert.equal(data.kpis.totalVendors, 3);
  assert.equal(data.kpis.totalActiveCities, 2);
  assert.equal(data.kpis.totalProducts, 2);
  assert.equal(data.kpis.pendingOrders, 1);
  assert.equal(data.kpis.completedOrders, 1);
  assert.equal(data.kpis.cancelledOrders, 1);
  // Commission: 10% of 1000 (100) + 15% of 500 (75) = 175
  assert.equal(data.kpis.totalMarketplaceCommission, 175);
  assert.equal(data.kpis.vendorEarnings, 1325);
  // Pending settlements: 1325 unsettled order net + 200 processing = 1525
  assert.equal(data.kpis.pendingSettlements, 1525);

  // Customer analytics
  assert.equal(data.customerAnalytics.newCustomers, 2);
  assert.equal(data.customerAnalytics.activeCustomers, 2); // cust-1 and cust-2 placed orders
  assert.equal(data.customerAnalytics.repeatCustomers, 1); // cust-1 placed 2 orders

  // Multi-vendor city performance
  const patna = data.cityPerformance.find((c) => c.cityId === "city-patna");
  assert.equal(patna.vendorCount, 2);
  assert.equal(patna.revenue, 1500);
  assert.equal(patna.vendors.length, 2);

  // Product analytics
  assert.equal(data.productAnalytics.lowStockCount, 1);
  assert.equal(data.productAnalytics.outOfStockCount, 1);
  assert.equal(data.productAnalytics.bestSellingProducts[0].unitsSold, 3);
  assert.equal(data.productAnalytics.popularCategories[0].categoryName, "Organic Vegetables");
});
