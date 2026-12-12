import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const {
  authorizeAdmin,
  requirePermission,
  requireSuperAdmin,
} = await import("../src/middleware/auth.middleware.js");
const {
  hasAdminPermission,
  resolveEffectivePermissions,
} = await import("../src/constants/permissions.js");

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

test("POST /api/admin/auth/register is not exposed (404)", async () => {
  const res = await request("POST", "/api/admin/auth/register", {
    email: "hacker@example.com",
    password: "Password@123",
  });
  assert.equal(res.status, 404);
});

test("POST /api/admin/auth/login validates missing/invalid credentials with 400", async () => {
  const res = await request("POST", "/api/admin/auth/login", {});
  assert.equal(res.status, 400);
  assert.equal(res.body.code, "VALIDATION_ERROR");

  const badEmail = await request("POST", "/api/admin/auth/login", {
    email: "not-an-email",
    password: "secret",
  });
  assert.equal(badEmail.status, 400);
  assert.equal(badEmail.body.code, "VALIDATION_ERROR");
});

test("Admin protected routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/auth/me"],
    ["POST", "/api/admin/auth/logout"],
    ["PATCH", "/api/admin/auth/change-password"],
    ["GET", "/api/admin/auth/sessions"],
    ["GET", "/api/admin/auth/login-history"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401);
    assert.equal(res.body.success, false);
  }
});

test("authorizeAdmin, requirePermission, and requireSuperAdmin enforce RBAC accurately", async () => {
  const runMw = (mw, user) =>
    new Promise((resolve) => {
      const req = { user };
      mw(req, {}, (err) => resolve(err));
    });

  // Non-admin rejected
  const vendorErr = await runMw(authorizeAdmin, { role: "vendor" });
  assert.equal(vendorErr.statusCode, 403);

  // Super Admin has unrestricted permissions
  const superAdmin = {
    role: "admin",
    adminProfile: { adminRole: "super_admin", permissions: [] },
  };
  assert.deepEqual(resolveEffectivePermissions(superAdmin), ["*"]);
  assert.equal(hasAdminPermission(superAdmin, "finance"), true);
  assert.equal(await runMw(requireSuperAdmin, superAdmin), undefined);
  assert.equal(await runMw(requirePermission("finance"), superAdmin), undefined);

  // Support Manager lacks finance & delete permissions
  const supportMgr = {
    role: "admin",
    adminProfile: { adminRole: "support_manager", permissions: [] },
  };
  assert.equal(hasAdminPermission(supportMgr, "view"), true);
  assert.equal(hasAdminPermission(supportMgr, "finance"), false);
  const finErr = await runMw(requirePermission("finance"), supportMgr);
  assert.equal(finErr.statusCode, 403);
  const saErr = await runMw(requireSuperAdmin, supportMgr);
  assert.equal(saErr.statusCode, 403);
});
