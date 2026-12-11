import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { computeDashboardMetrics } = await import(
  "../src/services/vendorDashboard.service.js"
);

let server;
let baseUrl;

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

test("GET /api/vendor/dashboard rejects unauthenticated requests with 401", async () => {
  const res = await fetch(`${baseUrl}/api/vendor/dashboard`);
  const body = await res.json();
  assert.equal(res.status, 401);
  assert.equal(body.success, false);
});

test("computeDashboardMetrics aggregates revenue, orders, stock, and 7-day series accurately", () => {
  const now = new Date(2026, 11, 11, 14, 0, 0); // Dec 11, 2026
  const twoDaysAgo = new Date(2026, 11, 9, 10, 0, 0);
  const lastMonth = new Date(2026, 10, 15, 10, 0, 0);

  const products = [
    { Stock: 25, lowStockThreshold: 10 },
    { Stock: 8, lowStockThreshold: 10 },
    { Stock: 0, lowStockThreshold: 10 },
  ];

  const orders = [
    // Today new order: 500
    { status: "new", totalAmount: 500, orderDate: now, settlementStatus: "pending" },
    // Today processing order: 300
    { status: "processing", totalAmount: 300, orderDate: now, settlementStatus: "pending" },
    // Today cancelled order (excluded from revenue): 999
    { status: "cancelled", totalAmount: 999, orderDate: now, settlementStatus: "pending" },
    // 2 days ago delivered unsettled: 1000
    { status: "delivered", totalAmount: 1000, orderDate: twoDaysAgo, settlementStatus: "pending" },
    // Last month delivered already settled: 2000
    { status: "delivered", totalAmount: 2000, orderDate: lastMonth, settlementStatus: "settled" },
    // Ready for dispatch & out for delivery
    { status: "ready_for_dispatch", totalAmount: 200, orderDate: twoDaysAgo, settlementStatus: "pending" },
    { status: "out_for_delivery", totalAmount: 400, orderDate: twoDaysAgo, settlementStatus: "pending" },
  ];

  const metrics = computeDashboardMetrics({
    orders,
    products,
    commissionRate: 10,
    now,
  });

  assert.equal(metrics.stats.totalProducts, 3);
  assert.equal(metrics.stats.lowStockProducts, 2);
  assert.equal(metrics.stats.outOfStockProducts, 1);

  assert.equal(metrics.stats.todayRevenue, 800);
  assert.equal(metrics.stats.todayOrders, 3); // includes today's cancelled order count
  assert.equal(metrics.stats.totalOrders, 7);
  assert.equal(metrics.stats.pendingOrders, 4); // new, processing, ready_for_dispatch, out_for_delivery
  assert.equal(metrics.stats.completedOrders, 2);

  assert.equal(metrics.salesOverview.daily, 800);
  assert.equal(metrics.salesOverview.weekly, 2400); // 800 + 1000 + 200 + 400
  assert.equal(metrics.salesOverview.monthly, 2400);
  assert.equal(metrics.salesOverview.yearly, 4400);
  assert.equal(metrics.salesOverview.dailySeries.length, 7);
  assert.equal(metrics.salesOverview.dailySeries[6].revenue, 800);
  assert.equal(metrics.salesOverview.dailySeries[6].orders, 2);

  assert.equal(metrics.orderOverview.newOrders, 1);
  assert.equal(metrics.orderOverview.processing, 1);
  assert.equal(metrics.orderOverview.readyForDispatch, 1);
  assert.equal(metrics.orderOverview.outForDelivery, 1);
  assert.equal(metrics.orderOverview.delivered, 2);
  assert.equal(metrics.orderOverview.cancelled, 1);

  // Revenue analytics with 10% commission on 4400 total valid revenue
  assert.equal(metrics.revenueAnalytics.totalRevenue, 4400);
  assert.equal(metrics.revenueAnalytics.commissionAmount, 440);
  assert.equal(metrics.revenueAnalytics.netEarnings, 3960);
  // Available balance = delivered & unsettled (1000 * 0.9 = 900)
  assert.equal(metrics.revenueAnalytics.availableBalance, 900);
  // Pending payments = non-delivered valid orders ((500+300+200+400) * 0.9 = 1260)
  assert.equal(metrics.revenueAnalytics.pendingPayments, 1260);
});
