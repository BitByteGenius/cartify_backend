import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  validateVendorOrderReject,
  validateVendorOrderStatusUpdate,
} = await import("../src/validations/shop.validation.js");
const { validateOrderTransition, buildOrderInvoice } = await import(
  "../src/services/vendorOrder.service.js"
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

test("Vendor order routes reject unauthenticated requests with 401", async () => {
  const endpoints = [
    ["GET", "/api/vendor/orders"],
    ["GET", "/api/vendor/orders/507f1f77bcf86cd799439011"],
    ["GET", "/api/vendor/orders/507f1f77bcf86cd799439011/invoice"],
    ["PATCH", "/api/vendor/orders/507f1f77bcf86cd799439011/accept"],
    ["PATCH", "/api/vendor/orders/507f1f77bcf86cd799439011/reject"],
    ["PATCH", "/api/vendor/orders/507f1f77bcf86cd799439011/status"],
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

test("validateOrderTransition enforces valid workflow and rejection reason", () => {
  assert.equal(
    validateOrderTransition({ currentStatus: "new", nextStatus: "accepted" }),
    "accepted"
  );
  assert.equal(
    validateOrderTransition({
      currentStatus: "ready_for_dispatch",
      nextStatus: "out_for_delivery",
    }),
    "out_for_delivery"
  );
  assert.equal(
    validateOrderTransition({
      currentStatus: "delivered",
      nextStatus: "returned",
    }),
    "returned"
  );

  // Invalid backward transition
  assert.throws(
    () =>
      validateOrderTransition({
        currentStatus: "delivered",
        nextStatus: "processing",
      }),
    (err) => err.statusCode === 400 && /Cannot transition/i.test(err.message)
  );

  // Terminal cancelled state
  assert.throws(
    () =>
      validateOrderTransition({
        currentStatus: "cancelled",
        nextStatus: "accepted",
      }),
    (err) => err.statusCode === 400
  );

  // Missing rejection reason when required
  assert.throws(
    () =>
      validateOrderTransition({
        currentStatus: "new",
        nextStatus: "cancelled",
        rejectionReason: "",
        requireRejectionReason: true,
      }),
    (err) => err.statusCode === 400 && /reason is required/i.test(err.message)
  );
});

test("validateVendorOrderReject and validateVendorOrderStatusUpdate validate request bodies", () => {
  assert.ok(validateVendorOrderReject({ body: { reason: "no" } }).length > 0);
  assert.deepEqual(
    validateVendorOrderReject({ body: { reason: "Out of stock in hub" } }),
    []
  );
  assert.ok(
    validateVendorOrderStatusUpdate({ body: { status: "unknown_state" } })
      .length > 0
  );
  assert.deepEqual(
    validateVendorOrderStatusUpdate({ body: { status: "ready_for_dispatch" } }),
    []
  );
});

test("buildOrderInvoice generates accurate invoice totals and vendor info", () => {
  const invoice = buildOrderInvoice({
    order: {
      _id: "507f1f77bcf86cd799439011",
      status: "delivered",
      orderDate: new Date("2026-12-11T10:00:00Z"),
      totalAmount: 360,
      discountAmount: 40,
      deliveryCharge: 20,
      paymentMethod: "UPI",
      paymentStatus: "paid",
      address: { name: "Priya Patel", city: "Mumbai" },
      items: {
        items: [
          { productId: "p1", title: "Apples", price: 190, quantity: 2 },
        ],
      },
    },
    vendor: {
      firstName: "Aarav",
      lastName: "Sharma",
      email: "vendor@cartify.com",
      phoneNumber: "9876543210",
      assignedCity: { name: "Mumbai" },
      vendorProfile: { businessName: "FarmToBucket Mumbai Hub" },
    },
  });

  assert.equal(invoice.invoiceNumber, "INV-99439011");
  assert.equal(invoice.vendor.businessName, "FarmToBucket Mumbai Hub");
  assert.equal(invoice.vendor.city, "Mumbai");
  assert.equal(invoice.subtotal, 380);
  assert.equal(invoice.discountAmount, 40);
  assert.equal(invoice.deliveryCharge, 20);
  assert.equal(invoice.totalAmount, 360);
  assert.equal(invoice.items.length, 1);
});
