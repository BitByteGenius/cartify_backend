import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { validateAdminUserPayload } = await import(
  "../src/controllers/adminUsers.controller.js"
);
const { resolveEffectivePermissions, hasAdminPermission } = await import(
  "../src/constants/permissions.js"
);
const { requireSuperAdmin } = await import("../src/middleware/auth.middleware.js");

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

test("Admin user RBAC & audit log routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/users"],
    ["POST", "/api/admin/users"],
    ["PUT", "/api/admin/users/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/admin/users/507f1f77bcf86cd799439011/status"],
    ["DELETE", "/api/admin/users/507f1f77bcf86cd799439011"],
    ["GET", "/api/admin/audit-logs"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401, `${method} ${path} should return 401`);
  }
});

test("validateAdminUserPayload validates roles, emails, passwords, and assignedCityIds", () => {
  assert.ok(validateAdminUserPayload({}, { isUpdate: false }).length > 0);
  assert.deepEqual(
    validateAdminUserPayload(
      {
        firstName: "Neha",
        lastName: "Kulkarni",
        email: "neha@cartify.com",
        password: "Password@123",
        adminRole: "finance_manager",
        permissions: ["view", "finance"],
        assignedCityIds: ["507f1f77bcf86cd799439011"],
      },
      { isUpdate: false }
    ),
    []
  );
  assert.ok(
    validateAdminUserPayload(
      { adminRole: "unknown_role" },
      { isUpdate: true }
    ).length > 0
  );
});

test("requireSuperAdmin blocks non-super_admin roles and permits super_admin", async () => {
  const runGuard = (user) =>
    new Promise((resolve) => {
      requireSuperAdmin({ user }, {}, (err) => resolve(err));
    });

  assert.equal(
    await runGuard({ role: "admin", adminProfile: { adminRole: "super_admin" } }),
    undefined
  );

  const errCityAdmin = await runGuard({
    role: "admin",
    adminProfile: { adminRole: "city_admin" },
  });
  assert.equal(errCityAdmin.statusCode, 403);

  const cityAdminUser = {
    role: "admin",
    adminProfile: { adminRole: "city_admin", permissions: ["view", "edit"] },
  };
  assert.deepEqual(resolveEffectivePermissions(cityAdminUser), ["view", "edit"]);
  assert.equal(hasAdminPermission(cityAdminUser, "finance"), false);
  assert.equal(hasAdminPermission(cityAdminUser, "edit"), true);
});
