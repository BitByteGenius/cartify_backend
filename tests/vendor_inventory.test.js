import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { validateStockAdjustment } = await import(
  "../src/validations/shop.validation.js"
);
const { computeStockAdjustment } = await import(
  "../src/services/inventory.service.js"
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

test("Vendor inventory routes reject unauthenticated requests with 401", async () => {
  const endpoints = [
    ["GET", "/api/vendor/inventory"],
    ["GET", "/api/vendor/inventory/history"],
    ["GET", "/api/vendor/inventory/507f1f77bcf86cd799439011/history"],
    ["PATCH", "/api/vendor/inventory/507f1f77bcf86cd799439011/adjust"],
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

test("validateStockAdjustment rejects invalid payloads and accepts valid set/adjust payloads", () => {
  assert.ok(validateStockAdjustment({ body: { mode: "bad" } }).length > 0);
  assert.ok(
    validateStockAdjustment({ body: { mode: "set", stock: -5 } }).length > 0
  );
  assert.ok(
    validateStockAdjustment({ body: { mode: "adjust", delta: 0 } }).length > 0
  );
  assert.ok(
    validateStockAdjustment({
      body: { mode: "adjust", delta: 5, type: "invalid_type" },
    }).length > 0
  );

  assert.deepEqual(
    validateStockAdjustment({
      body: { mode: "set", stock: 25, type: "manual_set" },
    }),
    []
  );
  assert.deepEqual(
    validateStockAdjustment({
      body: { mode: "adjust", delta: 10, type: "restock" },
    }),
    []
  );
});

test("computeStockAdjustment prevents negative stock and computes movement deltas accurately", () => {
  const restock = computeStockAdjustment({
    currentStock: 10,
    mode: "adjust",
    delta: 15,
    type: "restock",
  });
  assert.equal(restock.previousStock, 10);
  assert.equal(restock.newStock, 25);
  assert.equal(restock.quantityChange, 15);
  assert.equal(restock.type, "restock");

  const manualSet = computeStockAdjustment({
    currentStock: 25,
    mode: "set",
    stock: 18,
  });
  assert.equal(manualSet.previousStock, 25);
  assert.equal(manualSet.newStock, 18);
  assert.equal(manualSet.quantityChange, -7);
  assert.equal(manualSet.type, "manual_set");

  assert.throws(
    () =>
      computeStockAdjustment({
        currentStock: 4,
        mode: "adjust",
        delta: -5,
      }),
    (err) => err.statusCode === 400 && /Insufficient stock/i.test(err.message)
  );
});
