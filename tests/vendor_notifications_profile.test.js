import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { assertNoRestrictedProfileFields } = await import(
  "../src/controllers/vendorProfile.controller.js"
);
const { validateVendorChangePassword } = await import(
  "../src/validations/user.validation.js"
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

test("Vendor notifications and profile routes reject unauthenticated requests with 401", async () => {
  const endpoints = [
    ["GET", "/api/vendor/notifications"],
    ["PATCH", "/api/vendor/notifications/read-all"],
    ["PATCH", "/api/vendor/notifications/507f1f77bcf86cd799439011/read"],
    ["GET", "/api/vendor/profile"],
    ["PUT", "/api/vendor/profile"],
    ["POST", "/api/vendor/profile/logo"],
    ["PATCH", "/api/vendor/profile/change-password"],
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

test("assertNoRestrictedProfileFields blocks vendor attempts to alter assignedCity or permissions", () => {
  assert.doesNotThrow(() =>
    assertNoRestrictedProfileFields({
      firstName: "Aarav",
      businessName: "Mumbai Hub",
      notificationPreferences: { orderAlerts: false },
    })
  );

  for (const restricted of [
    { assignedCity: "other-city" },
    { cityId: "other-city" },
    { role: "admin" },
    { commissionRate: 0 },
    { accountStatus: "active" },
    { vendorProfile: { canFeatureProducts: true } },
  ]) {
    assert.throws(
      () => assertNoRestrictedProfileFields(restricted),
      (err) => err.statusCode === 403
    );
  }
});

test("validateVendorChangePassword requires currentPassword and 6+ char newPassword", () => {
  assert.ok(validateVendorChangePassword({ body: {} }).length >= 2);
  assert.ok(
    validateVendorChangePassword({
      body: { currentPassword: "old", newPassword: "123" },
    }).length > 0
  );
  assert.deepEqual(
    validateVendorChangePassword({
      body: { currentPassword: "Vendor@123", newPassword: "NewPassword@123" },
    }),
    []
  );
});
