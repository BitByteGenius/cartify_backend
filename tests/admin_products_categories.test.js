import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  validateAdminProductCreate,
  validateAdminProductApproval,
  validateAdminCategoryCreate,
  validateAdminCategoryReorder,
} = await import("../src/validations/admin.validation.js");
const { buildPublicProductFilter } = await import(
  "../src/controllers/product.controller.js"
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

test("Admin product and category routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/products"],
    ["POST", "/api/admin/products"],
    ["PUT", "/api/admin/products/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/admin/products/507f1f77bcf86cd799439011/approval"],
    ["PATCH", "/api/admin/products/507f1f77bcf86cd799439011/status"],
    ["PATCH", "/api/admin/products/507f1f77bcf86cd799439011/featured"],
    ["DELETE", "/api/admin/products/507f1f77bcf86cd799439011"],
    ["GET", "/api/admin/categories"],
    ["POST", "/api/admin/categories"],
    ["PATCH", "/api/admin/categories/reorder"],
    ["PUT", "/api/admin/categories/507f1f77bcf86cd799439011"],
    ["DELETE", "/api/admin/categories/507f1f77bcf86cd799439011"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  }
});

test("Admin product & category validations enforce vendorId, pricing, rejection reason, and category rules", () => {
  assert.ok(validateAdminProductCreate({ body: {} }).length > 0);
  assert.deepEqual(
    validateAdminProductCreate({
      body: {
        Title: "Organic Mangoes",
        Price: 180,
        SalePrice: 150,
        Stock: 30,
        Thumbnail: "https://example.com/mango.jpg",
        vendorId: "507f1f77bcf86cd799439011",
      },
    }),
    []
  );

  assert.ok(
    validateAdminProductApproval({
      body: { approvalStatus: "rejected", rejectionReason: "No" },
    }).length > 0
  );
  assert.deepEqual(
    validateAdminProductApproval({
      body: { approvalStatus: "rejected", rejectionReason: "Missing organic label" },
    }),
    []
  );

  assert.deepEqual(
    validateAdminCategoryCreate({
      body: {
        name: "Organic Vegetables",
        image: "https://example.com/veg.jpg",
        visibility: "selected_cities",
        cityIds: ["507f1f77bcf86cd799439011"],
      },
    }),
    []
  );
  assert.ok(
    validateAdminCategoryCreate({
      body: { name: "Dairy", image: "https://x.com/a.jpg", visibility: "bad" },
    }).length > 0
  );

  assert.deepEqual(
    validateAdminCategoryReorder({
      body: { orders: [{ id: "507f1f77bcf86cd799439011", displayOrder: 1 }] },
    }),
    []
  );
});

test("buildPublicProductFilter hides pending and rejected products from Customer App", () => {
  const filter = buildPublicProductFilter({});
  assert.deepEqual(filter.approvalStatus, { $nin: ["pending", "rejected"] });
});
