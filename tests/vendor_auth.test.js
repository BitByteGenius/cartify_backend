import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { requireVendorCity } = await import("../src/middleware/auth.middleware.js");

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

test("POST /api/vendor/auth/login validates missing credentials with 400", async () => {
  const res = await request("POST", "/api/vendor/auth/login", {});
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "VALIDATION_ERROR");
});

test("POST /api/vendor/auth/login validates malformed email and short phone", async () => {
  const badEmail = await request("POST", "/api/vendor/auth/login", {
    identifier: "bad@email",
    password: "secret",
  });
  assert.equal(badEmail.status, 400);
  assert.equal(badEmail.body.code, "VALIDATION_ERROR");

  const badPhone = await request("POST", "/api/vendor/auth/login", {
    identifier: "12345",
    password: "secret",
  });
  assert.equal(badPhone.status, 400);
  assert.equal(badPhone.body.code, "VALIDATION_ERROR");
});

test("POST /api/vendor/auth/forgot-password validates email format", async () => {
  const res = await request("POST", "/api/vendor/auth/forgot-password", {
    email: "not-an-email",
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, "VALIDATION_ERROR");
});

test("Vendor protected auth routes reject unauthenticated requests with 401", async () => {
  const meRes = await request("GET", "/api/vendor/auth/me");
  assert.equal(meRes.status, 401);
  assert.equal(meRes.body.success, false);

  const logoutRes = await request("POST", "/api/vendor/auth/logout", {});
  assert.equal(logoutRes.status, 401);
  assert.equal(logoutRes.body.success, false);
});

test("requireVendorCity rejects non-vendor, unassigned city, inactive city, suspended vendor, and mismatch", () => {
  const invoke = (user) =>
    new Promise((resolve) => {
      const req = { user };
      requireVendorCity(req, {}, (err) => resolve({ err, req }));
    });

  return Promise.all([
    invoke({ _id: "v1", role: "user" }).then(({ err }) => {
      assert.equal(err.statusCode, 403);
    }),
    invoke({
      _id: "v1",
      role: "vendor",
      vendorProfile: { accountStatus: "suspended" },
      assignedCity: { _id: "c1", isActive: true, vendorId: "v1" },
    }).then(({ err }) => {
      assert.equal(err.statusCode, 403);
      assert.match(err.message, /suspended/i);
    }),
    invoke({
      _id: "v1",
      role: "vendor",
      vendorProfile: { accountStatus: "active" },
      assignedCity: null,
    }).then(({ err }) => {
      assert.equal(err.statusCode, 403);
      assert.match(err.message, /No city assigned/i);
    }),
    invoke({
      _id: "v1",
      role: "vendor",
      vendorProfile: { accountStatus: "active" },
      assignedCity: { _id: "c1", isActive: false, vendorId: "v1" },
    }).then(({ err }) => {
      assert.equal(err.statusCode, 403);
      assert.match(err.message, /inactive/i);
    }),
    invoke({
      _id: "v1",
      role: "vendor",
      vendorProfile: { accountStatus: "active" },
      assignedCity: { _id: "c1", isActive: true, vendorId: "other-vendor" },
    }).then(({ err }) => {
      assert.equal(err.statusCode, 403);
      assert.match(err.message, /mismatch/i);
    }),
    invoke({
      _id: "v1",
      role: "vendor",
      vendorProfile: { accountStatus: "active" },
      assignedCity: { _id: "c1", isActive: true, vendorId: "v1" },
    }).then(({ err, req }) => {
      assert.equal(err, undefined);
      assert.equal(req.cityId, "c1");
      assert.equal(req.vendor._id, "v1");
    }),
    invoke({
      _id: "v2",
      role: "vendor",
      vendorProfile: { accountStatus: "active" },
      assignedCity: { _id: "c1", isActive: true, vendorId: null },
    }).then(({ err, req }) => {
      assert.equal(err, undefined);
      assert.equal(req.cityId, "c1");
      assert.equal(req.vendor._id, "v2");
    }),
  ]);
});
