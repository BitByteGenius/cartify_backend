import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { computeCustomerMetrics } = await import(
  "../src/services/adminCustomer.service.js"
);

let server;
let baseUrl;

const request = async (method, path, body = undefined) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, body: json };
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

test("Admin customer routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/customers"],
    ["GET", "/api/admin/customers/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/admin/customers/507f1f77bcf86cd799439011/block"],
    ["PATCH", "/api/users/city"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  }
});

test("computeCustomerMetrics resolves city-wise breakdown, LTV, AOV, and hides sensitive data", () => {
  const cities = [
    { _id: "city-patna", name: "Patna" },
    { _id: "city-delhi", name: "Delhi" },
  ];
  const customer = {
    _id: "cust-1",
    firstName: "Priya",
    lastName: "Patel",
    email: "priya@example.com",
    phoneNumber: "9876543210",
    selectedCityId: null,
    addresses: [{ city: "Patna" }],
    isActive: true,
    isBlocked: false,
    password: "should-not-appear",
  };
  const orders = [
    {
      _id: "o1",
      cityId: "city-patna",
      status: "delivered",
      totalAmount: 900,
      paymentMethod: "UPI",
      paymentStatus: "paid",
      orderDate: new Date("2026-12-10T10:00:00.000Z"),
    },
    {
      _id: "o2",
      cityId: "city-patna",
      status: "processing",
      totalAmount: 300,
      paymentMethod: "Card",
      paymentStatus: "paid",
      orderDate: new Date("2026-12-11T10:00:00.000Z"),
    },
    {
      _id: "o3",
      cityId: "city-delhi",
      status: "cancelled",
      totalAmount: 500,
      paymentMethod: "UPI",
      paymentStatus: "refunded",
      orderDate: new Date("2026-12-09T10:00:00.000Z"),
    },
  ];

  const metrics = computeCustomerMetrics({ customer, orders, cities });
  assert.equal(metrics.customer.cityId, "city-patna");
  assert.equal(metrics.customer.cityName, "Patna");
  assert.equal(metrics.customer.password, undefined);
  assert.equal(metrics.stats.totalOrders, 3);
  assert.equal(metrics.stats.completedOrders, 1);
  assert.equal(metrics.stats.cancelledOrders, 1);
  assert.equal(metrics.stats.lifetimeValue, 1200);
  assert.equal(metrics.stats.averageOrderValue, 600);
  assert.equal(metrics.cityBreakdown.length, 2);
});
