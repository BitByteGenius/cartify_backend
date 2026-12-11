import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  resolveAnalyticsRange,
  computeVendorAnalytics,
} = await import("../src/services/vendorAnalytics.service.js");
const { computeDiscountedSalePrice } = await import(
  "../src/controllers/vendorOffer.controller.js"
);
const { validateVendorOffer } = await import(
  "../src/validations/shop.validation.js"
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

test("Vendor analytics & offers routes reject unauthenticated requests with 401", async () => {
  const endpoints = [
    ["GET", "/api/vendor/analytics"],
    ["GET", "/api/vendor/offers"],
    ["PUT", "/api/vendor/offers/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/vendor/offers/507f1f77bcf86cd799439011/toggle"],
  ];

  for (const [method, urlPath] of endpoints) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify({}),
    });
    assert.equal(res.status, 401, `Expected 401 for ${method} ${urlPath}`);
  }
});

test("resolveAnalyticsRange resolves presets and custom ranges correctly", () => {
  const now = new Date(2026, 11, 11, 15, 0, 0);

  const today = resolveAnalyticsRange({ preset: "today", now });
  assert.equal(today.startDate.getDate(), 11);
  assert.equal(today.endDate.getDate(), 11);

  const yesterday = resolveAnalyticsRange({ preset: "yesterday", now });
  assert.equal(yesterday.startDate.getDate(), 10);
  assert.equal(yesterday.endDate.getDate(), 10);

  const custom = resolveAnalyticsRange({
    preset: "custom",
    from: "2026-12-01",
    to: "2026-12-05",
    now,
  });
  assert.equal(custom.startDate.getDate(), 1);
  assert.equal(custom.endDate.getDate(), 5);
});

test("computeVendorAnalytics produces charts, order performance, best sellers, and category sales", () => {
  const now = new Date(2026, 11, 11, 16, 0, 0);
  const { startDate, endDate } = resolveAnalyticsRange({ preset: "7d", now });

  const categories = [
    { _id: "cat-1", name: "Fruits & Veg" },
    { _id: "cat-2", name: "Dairy" },
  ];
  const products = [
    { _id: "p1", Title: "Organic Apples", CategoryId: "cat-1" },
    { _id: "p2", Title: "A2 Milk", CategoryId: "cat-2" },
  ];
  const orders = [
    {
      status: "delivered",
      totalAmount: 500,
      orderDate: new Date(2026, 11, 10, 11, 0, 0),
      items: {
        items: [
          { productId: "p1", title: "Organic Apples", price: 200, quantity: 2 },
          { productId: "p2", title: "A2 Milk", price: 100, quantity: 1 },
        ],
      },
    },
    {
      status: "cancelled",
      totalAmount: 200,
      orderDate: new Date(2026, 11, 11, 12, 0, 0),
      items: { items: [] },
    },
  ];

  const analytics = computeVendorAnalytics({
    orders,
    products,
    categories,
    startDate,
    endDate,
    now,
  });

  assert.equal(analytics.totalRevenue, 500);
  assert.equal(analytics.dailySalesChart.length, 7);
  assert.equal(analytics.weeklyRevenueChart.length, 4);
  assert.equal(analytics.monthlyRevenueChart.length, 6);
  assert.equal(analytics.orderPerformance.totalOrders, 2);
  assert.equal(analytics.orderPerformance.deliveredOrders, 1);
  assert.equal(analytics.orderPerformance.fulfillmentRate, 50);
  assert.equal(analytics.bestSellingProducts[0].title, "Organic Apples");
  assert.equal(analytics.bestSellingProducts[0].revenue, 400);
  assert.equal(analytics.categorySales[0].categoryName, "Fruits & Veg");
  assert.equal(analytics.categorySales[0].percentage, 80);
});

test("computeDiscountedSalePrice and validateVendorOffer enforce valid discount bounds", () => {
  assert.equal(
    computeDiscountedSalePrice({
      mrp: 200,
      discountType: "percentage",
      discountValue: 25,
      isActive: true,
    }),
    150
  );
  assert.equal(
    computeDiscountedSalePrice({
      mrp: 200,
      discountType: "fixed",
      discountValue: 40,
      isActive: true,
    }),
    160
  );
  assert.equal(
    computeDiscountedSalePrice({
      mrp: 200,
      discountType: "percentage",
      discountValue: 25,
      isActive: false,
    }),
    0
  );
  assert.throws(
    () =>
      computeDiscountedSalePrice({
        mrp: 200,
        discountType: "fixed",
        discountValue: 250,
        isActive: true,
      }),
    (err) => err.statusCode === 400
  );

  assert.ok(validateVendorOffer({ body: { discountValue: 0 } }).length > 0);
  assert.deepEqual(
    validateVendorOffer({
      body: { discountType: "percentage", discountValue: 15 },
    }),
    []
  );
});
