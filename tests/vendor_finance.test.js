import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  computeVendorFinanceSummary,
  buildEarningsCsvReport,
} = await import("../src/services/vendorFinance.service.js");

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

test("Vendor finance routes reject unauthenticated requests with 401 and expose no write routes", async () => {
  const getEarnings = await fetch(`${baseUrl}/api/vendor/earnings`);
  assert.equal(getEarnings.status, 401);

  const getReport = await fetch(`${baseUrl}/api/vendor/earnings/report`);
  assert.equal(getReport.status, 401);

  // Vendors cannot manually create or modify financial records
  const postEarnings = await fetch(`${baseUrl}/api/vendor/earnings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount: 99999 }),
  });
  assert.equal(postEarnings.status, 404);
});

test("computeVendorFinanceSummary computes gross, commission, refunds, net earnings, and settlements", () => {
  const orders = [
    {
      _id: "507f1f77bcf86cd799439011",
      status: "delivered",
      totalAmount: 1000,
      paymentMethod: "UPI",
      paymentStatus: "paid",
      settlementStatus: "pending",
      orderDate: new Date("2026-12-10T10:00:00Z"),
    },
    {
      _id: "507f1f77bcf86cd799439012",
      status: "processing",
      totalAmount: 500,
      paymentMethod: "Card",
      paymentStatus: "paid",
      settlementStatus: "pending",
      orderDate: new Date("2026-12-11T10:00:00Z"),
    },
    {
      _id: "507f1f77bcf86cd799439013",
      status: "cancelled",
      totalAmount: 250,
      paymentMethod: "UPI",
      paymentStatus: "refunded",
      orderDate: new Date("2026-12-11T11:00:00Z"),
    },
  ];

  const settlements = [
    {
      _id: "607f1f77bcf86cd799439001",
      settlementNumber: "SET-2026-0001",
      amount: 2000,
      status: "paid",
      paymentMethod: "NEFT",
      settlementDate: new Date("2026-12-05T10:00:00Z"),
    },
    {
      _id: "607f1f77bcf86cd799439002",
      settlementNumber: "SET-2026-0002",
      amount: 100,
      status: "processing",
      paymentMethod: "NEFT",
      settlementDate: new Date("2026-12-11T12:00:00Z"),
    },
  ];

  const result = computeVendorFinanceSummary({
    orders,
    settlements,
    commissionRate: 10,
    otherChargeRate: 2,
  });

  assert.equal(result.summary.totalSalesCount, 2);
  assert.equal(result.summary.grossRevenue, 1500);
  assert.equal(result.summary.marketplaceCommission, 150);
  assert.equal(result.summary.otherCharges, 30);
  assert.equal(result.summary.refunds, 250);
  assert.equal(result.summary.netEarnings, 1320);
  // Delivered unsettled net: 1000 - 100 - 20 = 880; minus 100 processing = 780
  assert.equal(result.summary.availableBalance, 780);
  // Processing order net (500 - 50 - 10 = 440) + processing settlement (100) = 540
  assert.equal(result.summary.pendingSettlement, 540);
  assert.equal(result.summary.paidSettlement, 2000);

  assert.equal(result.transactions.length, 3);
  assert.equal(result.settlements.length, 2);

  const csv = buildEarningsCsvReport({
    summary: result.summary,
    transactions: result.transactions,
    vendor: {
      email: "vendor@cartify.com",
      assignedCity: { name: "Mumbai" },
      vendorProfile: { businessName: "Mumbai Hub" },
    },
  });
  assert.match(csv, /Cartify Vendor Earnings Report/);
  assert.match(csv, /Gross Revenue,1500/);
  assert.match(csv, /#99439011/);
});
