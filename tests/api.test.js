import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");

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
  return { status: res.status, headers: res.headers, body: json };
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

test("GET / returns health payload and security headers", async () => {
  const res = await request("GET", "/");
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.equal(res.headers.get("x-powered-by"), null);
});

test("GET /api/health returns healthy status", async () => {
  const res = await request("GET", "/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(res.body.timestamp);
});

test("Unknown route returns 404 JSON error", async () => {
  const res = await request("GET", "/api/does-not-exist");
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /Route not found/);
});

test("POST /api/auth/register rejects invalid payload with 400", async () => {
  const res = await request("POST", "/api/auth/register", {
    email: "invalid-email",
    password: "123",
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "VALIDATION_ERROR");
});

test("POST /api/auth/login rejects missing credentials with 400", async () => {
  const res = await request("POST", "/api/auth/login", {});
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});

test("POST /api/auth/forgot-password validates email format", async () => {
  const res = await request("POST", "/api/auth/forgot-password", {});
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});

test("Protected endpoints reject unauthenticated requests with 401", async () => {
  const protectedEndpoints = [
    ["GET", "/api/users/profile"],
    ["PUT", "/api/users/profile"],
    ["PATCH", "/api/users/profile"],
    ["DELETE", "/api/users/profile"],
    ["GET", "/api/users/address"],
    ["POST", "/api/users/address"],
    ["GET", "/api/orders"],
    ["POST", "/api/orders"],
    ["GET", "/api/auth/verification-status"],
    ["POST", "/api/products"],
    ["POST", "/api/categories"],
    ["POST", "/api/banners"],
    ["POST", "/api/coupons"],
  ];

  for (const [method, path] of protectedEndpoints) {
    const res = await request(
      method,
      path,
      method === "GET" || method === "HEAD" ? undefined : {}
    );
    assert.equal(
      res.status,
      401,
      `Expected 401 for ${method} ${path}, got ${res.status}`
    );
    assert.equal(res.body.success, false);
  }
});

test("Invalid ObjectId param returns 400 Bad Request", async () => {
  const res = await request("GET", "/api/products/not-a-valid-id");
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /Invalid id parameter/);
});
