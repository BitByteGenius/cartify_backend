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
const { normalizeVendorProductFields } = await import(
  "../src/controllers/vendorProduct.controller.js"
);
const { buildPublicProductFilter } = await import(
  "../src/controllers/product.controller.js"
);
const { default: Product } = await import("../src/models/product.model.js");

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

test("normalizeVendorProductFields preserves Brand, ProductType.variable, ProductAttributes, and ProductVariations", () => {
  const normalized = normalizeVendorProductFields({
    Title: "Organic Honeycrisp Apples",
    Price: 220,
    SalePrice: 179,
    Stock: 0,
    Thumbnail: "https://example.com/apple.jpg",
    ProductType: "ProductType.variable",
    Brand: {
      Name: "FarmToBucket Fresh",
      Images: "https://example.com/brand.jpg",
      IsFeatured: true,
    },
    ProductAttributes: [
      { Name: "Pack Size", Values: ["500g", "1kg"] },
    ],
    ProductVariations: [
      {
        Id: "v-500g",
        SKU: "APP-500",
        Price: 120,
        SalePrice: 99,
        Stock: 15,
        AttributeValues: { "Pack Size": "500g" },
      },
      {
        Id: "v-1kg",
        SKU: "APP-1K",
        Price: 220,
        SalePrice: 179,
        Stock: 20,
        AttributeValues: { "Pack Size": "1kg" },
      },
    ],
  });

  assert.equal(normalized.ProductType, "ProductType.variable");
  assert.equal(normalized.Brand.Name, "FarmToBucket Fresh");
  assert.equal(normalized.Brand.Id, "farmtobucketfresh");
  assert.equal(normalized.ProductAttributes.length, 1);
  assert.equal(normalized.ProductVariations.length, 2);
  assert.equal(normalized.Stock, 35);
});

test("validateVendorProductCreate validates variation selling price against MRP", () => {
  const errors = validateVendorProductCreate({
    body: {
      Title: "Organic Apples",
      Price: 200,
      Stock: 10,
      Thumbnail: "https://example.com/apple.jpg",
      ProductVariations: [
        { Price: 120, SalePrice: 150, Stock: 5 },
      ],
    },
  });
  assert.ok(errors.some((e) => /Variation #1 selling price cannot exceed MRP/i.test(e)));
});

test("Vendor product payload passes Mongoose schema and matches Customer App public filter", async () => {
  const normalized = normalizeVendorProductFields({
    Title: "Vendor Fresh Strawberries",
    SKU: "STR-001",
    Price: 240,
    SalePrice: 199,
    Stock: 10,
    Thumbnail: "https://example.com/berry.jpg",
    Images: ["https://example.com/berry.jpg"],
    CategoryId: "cat-101",
    SubcategoryId: "sub-202",
    IsFeatured: true,
    isActive: true,
    ProductType: "ProductType.variable",
    Brand: { Name: "BerryFarm", IsFeatured: true },
    ProductAttributes: [{ Name: "Pack Size", Values: ["250g", "500g"] }],
    ProductVariations: [
      {
        Id: "v-250",
        SKU: "STR-250",
        Price: 130,
        SalePrice: 110,
        Stock: 6,
        AttributeValues: { "Pack Size": "250g" },
      },
      {
        Id: "v-500",
        SKU: "STR-500",
        Price: 240,
        SalePrice: 199,
        Stock: 8,
        AttributeValues: { "Pack Size": "500g" },
      },
    ],
  });

  const doc = new Product({
    ...normalized,
    vendorId: "507f1f77bcf86cd799439011",
    cityId: "507f1f77bcf86cd799439012",
  });
  await doc.validate();

  const json = doc.toJSON();
  assert.equal(json.Title, "Vendor Fresh Strawberries");
  assert.equal(json.Stock, 14);
  assert.equal(json.ProductType, "ProductType.variable");
  assert.equal(json.Brand.Name, "BerryFarm");
  assert.equal(json.ProductVariations.length, 2);

  const filter = buildPublicProductFilter({
    categoryId: "sub-202",
    search: "Strawberries",
  });
  assert.deepEqual(filter.isActive, { $ne: false });
  assert.equal(filter.$and.length, 2);
  assert.deepEqual(filter.$and[0], {
    $or: [{ CategoryId: "sub-202" }, { SubcategoryId: "sub-202" }],
  });
});
