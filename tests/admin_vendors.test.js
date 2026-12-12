import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { requireVendorPermission } = await import(
  "../src/middleware/auth.middleware.js"
);
const {
  validateVendorCreate,
  validateVendorStatusUpdate,
  validateVendorPermissionsUpdate,
  validateVendorCityChange,
  validateVendorResetPassword,
} = await import("../src/validations/admin.validation.js");
const { computeVendorAdminDashboard } = await import(
  "../src/services/adminVendor.service.js"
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

test("Public vendor self-registration route does not exist (404)", async () => {
  const res = await request("POST", "/api/vendor/auth/register", {
    email: "self@vendor.com",
    password: "Password@123",
  });
  assert.equal(res.status, 404);
});

test("Admin vendor routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/vendors"],
    ["POST", "/api/admin/vendors"],
    ["GET", "/api/admin/vendors/507f1f77bcf86cd799439011"],
    ["PUT", "/api/admin/vendors/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/admin/vendors/507f1f77bcf86cd799439011/status"],
    ["PATCH", "/api/admin/vendors/507f1f77bcf86cd799439011/permissions"],
    ["PATCH", "/api/admin/vendors/507f1f77bcf86cd799439011/city"],
    ["PATCH", "/api/admin/vendors/507f1f77bcf86cd799439011/reset-password"],
    ["DELETE", "/api/admin/vendors/507f1f77bcf86cd799439011"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  }
});

test("requireVendorPermission enforces module permissions accurately", async () => {
  const invoke = (perm, vendor) =>
    new Promise((resolve) => {
      requireVendorPermission(perm)({ user: vendor, vendor }, {}, (err) =>
        resolve(err)
      );
    });

  const allowedVendor = {
    role: "vendor",
    vendorProfile: {
      permissions: { productManagement: true, earnings: true },
    },
  };
  assert.equal(await invoke("productManagement", allowedVendor), undefined);

  const restrictedVendor = {
    role: "vendor",
    vendorProfile: {
      permissions: { productManagement: false, earnings: false },
    },
  };
  const errProd = await invoke("productManagement", restrictedVendor);
  assert.equal(errProd.statusCode, 403);
  assert.match(errProd.message, /disabled/i);

  const errEarn = await invoke("earnings", restrictedVendor);
  assert.equal(errEarn.statusCode, 403);
});

test("Vendor validation helpers validate creation, status, permissions, city, and password", () => {
  assert.ok(validateVendorCreate({ body: {} }).length > 0);
  assert.ok(
    validateVendorCreate({
      body: {
        firstName: "Aarav",
        lastName: "Sharma",
        businessName: "Fresh Patna",
        email: "aarav@fresh.com",
        password: "Password@123",
        assignedCity: "507f1f77bcf86cd799439011",
      },
    }).some((e) => e.toLowerCase().includes("commission"))
  );
  assert.deepEqual(
    validateVendorCreate({
      body: {
        firstName: "Aarav",
        lastName: "Sharma",
        businessName: "Fresh Patna",
        email: "aarav@fresh.com",
        password: "Password@123",
        assignedCity: "507f1f77bcf86cd799439011",
        commissionRate: 12,
      },
    }),
    []
  );

  assert.deepEqual(
    validateVendorStatusUpdate({ body: { accountStatus: "suspended", isBlocked: true } }),
    []
  );
  assert.ok(validateVendorStatusUpdate({ body: {} }).length > 0);

  assert.deepEqual(
    validateVendorPermissionsUpdate({ body: { productManagement: false, analytics: true } }),
    []
  );
  assert.ok(
    validateVendorPermissionsUpdate({ body: { productManagement: "yes" } }).length > 0
  );

  assert.deepEqual(
    validateVendorCityChange({ body: { cityId: "507f1f77bcf86cd799439011" } }),
    []
  );
  assert.ok(validateVendorCityChange({ body: { cityId: "bad" } }).length > 0);

  assert.deepEqual(validateVendorResetPassword({ body: { password: "NewPass@123" } }), []);
  assert.ok(validateVendorResetPassword({ body: { password: "123" } }).length > 0);
});

test("computeVendorAdminDashboard computes vendor stats, financials, settlements, and logs", () => {
  const vendor = {
    _id: "v1",
    firstName: "Aarav",
    lastName: "Sharma",
    email: "aarav@fresh.com",
    vendorProfile: { businessName: "Fresh Patna", commissionRate: 10 },
  };
  const orders = [
    {
      _id: "o1",
      status: "delivered",
      totalAmount: 1000,
      settlementStatus: "pending",
      orderDate: new Date(),
      paymentMethod: "UPI",
    },
    {
      _id: "o2",
      status: "processing",
      totalAmount: 500,
      settlementStatus: "pending",
      orderDate: new Date(),
      paymentMethod: "Card",
    },
    {
      _id: "o3",
      status: "cancelled",
      totalAmount: 200,
      paymentStatus: "refunded",
      orderDate: new Date(),
      paymentMethod: "UPI",
    },
  ];
  const products = [
    { _id: "p1", Stock: 15, isActive: true },
    { _id: "p2", Stock: 0, isActive: false },
  ];
  const settlements = [
    { _id: "s1", settlementNumber: "SET-001", amount: 500, status: "paid" },
  ];

  const dashboard = computeVendorAdminDashboard({
    vendor,
    orders,
    products,
    settlements,
    loginHistory: [{ id: "sess-1", status: "active", deviceLabel: "Vendor App" }],
    recentActivity: [{ id: "aud-1", action: "VENDOR_UPDATED" }],
  });

  assert.equal(dashboard.stats.totalOrders, 3);
  assert.equal(dashboard.stats.completedOrders, 1);
  assert.equal(dashboard.stats.pendingOrders, 1);
  assert.equal(dashboard.stats.cancelledOrders, 1);
  assert.equal(dashboard.stats.totalProducts, 2);
  assert.equal(dashboard.stats.activeProducts, 1);
  assert.equal(dashboard.financials.grossRevenue, 1500);
  assert.equal(dashboard.financials.commission, 150);
  assert.equal(dashboard.financials.netEarnings, 1350);
  assert.equal(dashboard.financials.paidSettlements, 500);
  assert.equal(dashboard.loginHistory.length, 1);
  assert.equal(dashboard.recentActivity.length, 1);
});
