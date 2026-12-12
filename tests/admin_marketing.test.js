import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  validateAdminBannerCreate,
  validateAdminCouponCreate,
} = await import("../src/validations/admin.validation.js");
const { computeOfferDiscount } = await import(
  "../src/services/adminCoupon.service.js"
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

test("Admin banner and coupon routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/banners"],
    ["POST", "/api/admin/banners"],
    ["PUT", "/api/admin/banners/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/admin/banners/507f1f77bcf86cd799439011/status"],
    ["DELETE", "/api/admin/banners/507f1f77bcf86cd799439011"],
    ["GET", "/api/admin/coupons"],
    ["POST", "/api/admin/coupons"],
    ["PUT", "/api/admin/coupons/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/admin/coupons/507f1f77bcf86cd799439011/status"],
    ["DELETE", "/api/admin/coupons/507f1f77bcf86cd799439011"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  }
});

test("Banner & coupon validators enforce required fields and schedule bounds", () => {
  assert.ok(validateAdminBannerCreate({ body: {} }).length > 0);
  assert.deepEqual(
    validateAdminBannerCreate({
      body: {
        imageUrl: "https://example.com/banner.jpg",
        redirectType: "category",
        startDate: "2026-12-01",
        expiryDate: "2026-12-31",
      },
    }),
    []
  );
  assert.ok(
    validateAdminBannerCreate({
      body: {
        imageUrl: "https://example.com/banner.jpg",
        startDate: "2026-12-31",
        expiryDate: "2026-12-01",
      },
    }).length > 0
  );

  assert.deepEqual(
    validateAdminCouponCreate({
      body: {
        code: "ORGANIC20",
        discountType: "percentage",
        discountValue: 20,
        expiryDate: "2027-01-31",
        scope: "city",
      },
    }),
    []
  );
  assert.ok(
    validateAdminCouponCreate({
      body: {
        code: "BAD",
        discountType: "percentage",
        discountValue: 120,
        expiryDate: "2027-01-31",
      },
    }).length > 0
  );
});

test("computeOfferDiscount enforces percentage cap, minAmount, perCustomerLimit, and city/category scope", () => {
  const now = new Date("2026-12-12T10:00:00.000Z");
  const coupon = {
    code: "PATNA20",
    discountType: "percentage",
    discountValue: 20,
    minAmount: 300,
    maxDiscountAmount: 100,
    usageLimit: 50,
    usedCount: 10,
    perCustomerLimit: 2,
    scope: "city",
    cityIds: ["city-patna"],
    isActive: true,
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    expiryDate: new Date("2026-12-31T23:59:59.000Z"),
  };

  // Eligible city + capped at maxDiscountAmount=100
  const discount = computeOfferDiscount({
    coupon,
    orderAmount: 1000,
    cityId: "city-patna",
    customerUsageCount: 1,
    now,
  });
  assert.equal(discount, 100);

  // Wrong city rejected
  assert.throws(
    () =>
      computeOfferDiscount({
        coupon,
        orderAmount: 1000,
        cityId: "city-delhi",
        customerUsageCount: 0,
        now,
      }),
    /selected city/i
  );

  // Per-customer limit reached
  assert.throws(
    () =>
      computeOfferDiscount({
        coupon,
        orderAmount: 1000,
        cityId: "city-patna",
        customerUsageCount: 2,
        now,
      }),
    /usage limit/i
  );

  // Below minAmount
  assert.throws(
    () =>
      computeOfferDiscount({
        coupon,
        orderAmount: 200,
        cityId: "city-patna",
        customerUsageCount: 0,
        now,
      }),
    /Minimum order amount/i
  );
});
