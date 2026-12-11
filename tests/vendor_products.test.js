import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  validateVendorProductCreate,
  validateVendorProductUpdate,
  validateProductStatusToggle,
} = await import("../src/validations/shop.validation.js");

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

test("Vendor product & category routes reject unauthenticated requests with 401", async () => {
  const endpoints = [
    ["GET", "/api/vendor/categories"],
    ["GET", "/api/vendor/products"],
    ["POST", "/api/vendor/products"],
    ["PUT", "/api/vendor/products/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/vendor/products/507f1f77bcf86cd799439011/status"],
    ["DELETE", "/api/vendor/products/507f1f77bcf86cd799439011"],
    ["POST", "/api/vendor/products/upload-images"],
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

test("validateVendorProductCreate validates MRP, selling price, stock, and image", () => {
  const invalidErrors = validateVendorProductCreate({
    body: {
      Title: "",
      Price: 100,
      SalePrice: 150,
      Stock: 2.5,
    },
  });
  assert.ok(invalidErrors.some((e) => /Product name/i.test(e)));
  assert.ok(invalidErrors.some((e) => /exceed MRP/i.test(e)));
  assert.ok(invalidErrors.some((e) => /non-negative integer/i.test(e)));
  assert.ok(invalidErrors.some((e) => /image is required/i.test(e)));

  const validErrors = validateVendorProductCreate({
    body: {
      Title: "Organic Basmati Rice",
      Price: 220,
      SalePrice: 185,
      Stock: 25,
      Thumbnail: "https://example.com/rice.jpg",
    },
  });
  assert.deepEqual(validErrors, []);
});

test("validateVendorProductUpdate allows partial updates and rejects negative stock", () => {
  assert.deepEqual(
    validateVendorProductUpdate({ body: { Stock: 12 } }),
    []
  );
  const errors = validateVendorProductUpdate({ body: { Stock: -1 } });
  assert.equal(errors.length, 1);
});

test("validateProductStatusToggle enforces boolean isActive", () => {
  assert.equal(
    validateProductStatusToggle({ body: { isActive: "true" } }).length,
    1
  );
  assert.deepEqual(
    validateProductStatusToggle({ body: { isActive: false } }),
    []
  );
});
