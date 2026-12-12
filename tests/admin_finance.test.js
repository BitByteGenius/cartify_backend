import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  resolveEffectiveCommissionSpec,
  calculateOrderCommission,
  computeVendorAvailableLedger,
  computeVendorWeeklyAndMonthlyBreakdown,
  validateCommissionPayload,
} = await import("../src/services/adminFinance.service.js");
const { hasAdminPermission } = await import("../src/constants/permissions.js");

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

test("Admin finance routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/finance/summary"],
    ["GET", "/api/admin/finance/vendors/507f1f77bcf86cd799439011"],
    ["GET", "/api/admin/finance/commissions"],
    ["PATCH", "/api/admin/finance/commissions/global"],
    [
      "PATCH",
      "/api/admin/finance/commissions/city/507f1f77bcf86cd799439011",
    ],
    [
      "PATCH",
      "/api/admin/finance/commissions/vendor/507f1f77bcf86cd799439011",
    ],
    ["GET", "/api/admin/finance/settlements"],
    ["POST", "/api/admin/finance/settlements"],
    [
      "PATCH",
      "/api/admin/finance/settlements/507f1f77bcf86cd799439011/approve",
    ],
    ["PATCH", "/api/admin/finance/settlements/507f1f77bcf86cd799439011/pay"],
    [
      "PATCH",
      "/api/admin/finance/settlements/507f1f77bcf86cd799439011/reject",
    ],
    ["GET", "/api/admin/finance/reports/export"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401, `${method} ${path} should return 401`);
  }
});

test("Per-vendor commission takes priority and supports percentage and fixed modes", () => {
  const settings = {
    globalCommission: { commissionType: "percentage", commissionValue: 10 },
  };
  const city = {
    commissionOverride: {
      isActive: true,
      commissionType: "percentage",
      commissionValue: 12,
    },
  };
  const vendorWith15Pct = {
    vendorProfile: {
      useCustomCommission: true,
      commissionType: "percentage",
      commissionValue: 15,
    },
  };
  const vendorWithFixed = {
    vendorProfile: {
      useCustomCommission: true,
      commissionType: "fixed",
      commissionValue: 45,
    },
  };

  const specPct = resolveEffectiveCommissionSpec({
    vendor: vendorWith15Pct,
    city,
    settings,
  });
  assert.equal(specPct.source, "vendor");
  assert.equal(specPct.commissionValue, 15);
  assert.equal(calculateOrderCommission({ orderAmount: 500, spec: specPct }), 75);

  const specFixed = resolveEffectiveCommissionSpec({
    vendor: vendorWithFixed,
    city,
    settings,
  });
  assert.equal(specFixed.source, "vendor");
  assert.equal(calculateOrderCommission({ orderAmount: 500, spec: specFixed }), 45);
  assert.equal(calculateOrderCommission({ orderAmount: 30, spec: specFixed }), 30);
});

test("computeVendorWeeklyAndMonthlyBreakdown tracks vendor weekly and monthly net earnings", () => {
  const now = new Date(2026, 11, 12, 12, 0, 0); // Dec 12, 2026
  const twoDaysAgo = new Date(2026, 11, 10, 10, 0, 0);
  const tenDaysAgoSameMonth = new Date(2026, 11, 2, 10, 0, 0);
  const lastMonth = new Date(2026, 10, 20, 10, 0, 0);

  const vendor = {
    vendorProfile: {
      useCustomCommission: true,
      commissionType: "percentage",
      commissionValue: 10,
    },
  };

  const orders = [
    { _id: "w1", status: "delivered", totalAmount: 1000, orderDate: twoDaysAgo },
    { _id: "m1", status: "delivered", totalAmount: 2000, orderDate: tenDaysAgoSameMonth },
    { _id: "lm1", status: "delivered", totalAmount: 500, orderDate: lastMonth },
    { _id: "c1", status: "cancelled", totalAmount: 800, orderDate: twoDaysAgo },
  ];

  const stats = computeVendorWeeklyAndMonthlyBreakdown({
    orders,
    vendor,
    now,
    weeks: 4,
    months: 3,
  });

  // Weekly includes w1 (1000 gross, 100 comm, 900 net) and ignores cancelled c1
  assert.equal(stats.weeklyGrossSales, 1000);
  assert.equal(stats.weeklyCommission, 100);
  assert.equal(stats.weeklyEarnings, 900);
  assert.equal(stats.weeklyOrdersCount, 1);

  // This month includes w1 + m1 (3000 gross, 300 comm, 2700 net)
  assert.equal(stats.monthlyGrossSales, 3000);
  assert.equal(stats.monthlyCommission, 300);
  assert.equal(stats.monthlyEarnings, 2700);
  assert.equal(stats.monthlyOrdersCount, 2);

  assert.equal(stats.weeklySeries.length, 4);
  assert.equal(stats.monthlySeries.length, 3);
  assert.equal(stats.monthlySeries[2].netEarnings, 2700);
  assert.equal(stats.monthlySeries[1].netEarnings, 450);
});

test("validateCommissionPayload enforces percentage bounds and non-negative fixed rates", () => {
  assert.throws(() =>
    validateCommissionPayload({ commissionType: "percentage", commissionValue: 120 })
  );
  assert.throws(() =>
    validateCommissionPayload({ commissionType: "fixed", commissionValue: -5 })
  );
  assert.deepEqual(
    validateCommissionPayload({ commissionType: "fixed", commissionValue: 25.556 }),
    { commissionType: "fixed", commissionValue: 25.56 }
  );
});

test("computeVendorAvailableLedger deducts open settlements and ignores cancelled orders", () => {
  const vendor = {
    vendorProfile: {
      useCustomCommission: true,
      commissionType: "percentage",
      commissionValue: 10,
    },
  };
  const orders = [
    {
      _id: "ord1",
      status: "delivered",
      totalAmount: 1000,
      commissionAmount: 100,
      netAmount: 900,
      settlementStatus: "pending",
      orderDate: new Date(),
    },
    {
      _id: "ord2",
      status: "delivered",
      totalAmount: 500,
      commissionAmount: 50,
      netAmount: 450,
      settlementStatus: "settled",
      orderDate: new Date(),
    },
    {
      _id: "ord3",
      status: "cancelled",
      totalAmount: 400,
      settlementStatus: "pending",
      orderDate: new Date(),
    },
  ];
  const settlements = [
    { status: "paid", amount: 450 },
    { status: "approved", amount: 300 },
  ];

  const ledger = computeVendorAvailableLedger({
    orders,
    settlements,
    vendor,
    city: null,
  });

  assert.equal(ledger.grossSales, 1500);
  assert.equal(ledger.marketplaceCommission, 150);
  assert.equal(ledger.netEarnings, 1350);
  assert.equal(ledger.paidSettlement, 450);
  assert.equal(ledger.openSettlement, 300);
  assert.equal(ledger.availableForSettlement, 600);
  assert.deepEqual(ledger.eligibleOrderIds, ["ord1"]);
});

test("RBAC grants finance permission to super_admin and finance_manager but denies city_admin", () => {
  assert.equal(
    hasAdminPermission(
      { role: "admin", adminProfile: { adminRole: "super_admin" } },
      "finance"
    ),
    true
  );
  assert.equal(
    hasAdminPermission(
      { role: "admin", adminProfile: { adminRole: "finance_manager" } },
      "finance"
    ),
    true
  );
  assert.equal(
    hasAdminPermission(
      { role: "admin", adminProfile: { adminRole: "city_admin" } },
      "finance"
    ),
    false
  );
});
