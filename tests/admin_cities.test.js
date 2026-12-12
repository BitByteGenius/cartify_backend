import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  validateCityCreate,
  validateCityStatusToggle,
  validateCityVendorsAssign,
} = await import("../src/validations/admin.validation.js");
const { computeCityDashboardMetrics } = await import(
  "../src/services/adminCity.service.js"
);
const { buildPublicProductFilter } = await import(
  "../src/controllers/product.controller.js"
);

let server;
let baseUrl;

const request = async (method, path, body = undefined, headers = {}) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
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

test("Admin city routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/cities"],
    ["GET", "/api/admin/cities/vendor-options"],
    ["POST", "/api/admin/cities"],
    ["PUT", "/api/admin/cities/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/admin/cities/507f1f77bcf86cd799439011/status"],
    ["PUT", "/api/admin/cities/507f1f77bcf86cd799439011/vendors"],
    ["DELETE", "/api/admin/cities/507f1f77bcf86cd799439011"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  }
});

test("validateCityCreate, validateCityStatusToggle, and validateCityVendorsAssign allow multiple vendors per city", () => {
  assert.ok(validateCityCreate({ body: {} }).length > 0);
  assert.deepEqual(
    validateCityCreate({
      body: {
        name: "Patna",
        code: "PAT",
        pinCodes: ["800001", "800002"],
        vendorIds: ["507f1f77bcf86cd799439011", "507f1f77bcf86cd799439012"],
      },
    }),
    []
  );

  assert.ok(validateCityStatusToggle({ body: { isActive: "yes" } }).length > 0);
  assert.deepEqual(validateCityStatusToggle({ body: { isActive: false } }), []);

  assert.deepEqual(
    validateCityVendorsAssign({
      body: {
        vendorIds: ["507f1f77bcf86cd799439011", "507f1f77bcf86cd799439012"],
      },
    }),
    []
  );
  assert.ok(
    validateCityVendorsAssign({ body: { vendorIds: ["bad-id"] } }).length > 0
  );
});

test("computeCityDashboardMetrics supports multiple vendors in one city", () => {
  const now = new Date(2026, 11, 12, 12, 0, 0);
  const data = computeCityDashboardMetrics({
    city: { _id: "city-patna", name: "Patna", state: "Bihar", code: "PAT", isActive: true },
    vendors: [
      {
        _id: "v1",
        firstName: "Aarav",
        lastName: "Kumar",
        email: "v1@cartify.com",
        vendorProfile: { businessName: "Patna Greens", accountStatus: "active" },
      },
      {
        _id: "v2",
        firstName: "Riya",
        lastName: "Das",
        email: "v2@cartify.com",
        vendorProfile: { businessName: "Patna Dairy", accountStatus: "active" },
      },
    ],
    orders: [
      {
        _id: "o1",
        userId: "u1",
        vendorId: "v1",
        status: "delivered",
        totalAmount: 1200,
        orderDate: now,
        items: { items: [{ productId: "p1", title: "Organic Kale", price: 600, quantity: 2 }] },
      },
      {
        _id: "o2",
        userId: "u2",
        vendorId: "v2",
        status: "processing",
        totalAmount: 400,
        orderDate: now,
        items: { items: [{ productId: "p2", title: "A2 Milk", price: 200, quantity: 2 }] },
      },
    ],
    products: [
      { _id: "p1", Title: "Organic Kale", Stock: 25, lowStockThreshold: 10, isActive: true, CategoryId: "c1", vendorId: "v1" },
      { _id: "p2", Title: "A2 Milk", Stock: 4, lowStockThreshold: 10, isActive: true, CategoryId: "c1", vendorId: "v2" },
    ],
    categories: [{ _id: "c1", name: "Organic Food" }],
    now,
  });

  assert.equal(data.kpis.vendorCount, 2);
  assert.equal(data.vendors.length, 2);
  assert.equal(data.kpis.totalRevenue, 1600);
  assert.equal(data.kpis.totalOrders, 2);
  assert.equal(data.kpis.totalCustomers, 2);
  assert.equal(data.kpis.completedOrders, 1);
  assert.equal(data.kpis.pendingOrders, 1);
  assert.equal(data.inventoryStatus.lowStockProducts, 1);
  assert.equal(data.bestSellingProducts.length, 2);
});

test("buildPublicProductFilter supports optional cityId filter without breaking existing queries", () => {
  const withoutCity = buildPublicProductFilter({ featured: "true" });
  assert.equal(withoutCity.cityId, undefined);
  assert.equal(withoutCity.IsFeatured, true);

  const withCity = buildPublicProductFilter({
    cityId: "507f1f77bcf86cd799439011",
  });
  assert.equal(withCity.cityId, "507f1f77bcf86cd799439011");
});
