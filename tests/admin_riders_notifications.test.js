import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { computeRiderDeliveryStats } = await import(
  "../src/services/adminRider.service.js"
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

test("Admin rider & notification routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/riders"],
    ["POST", "/api/admin/riders"],
    ["GET", "/api/admin/riders/507f1f77bcf86cd799439011"],
    ["PUT", "/api/admin/riders/507f1f77bcf86cd799439011"],
    ["PATCH", "/api/admin/riders/507f1f77bcf86cd799439011/status"],
    ["GET", "/api/admin/riders/deliveries"],
    [
      "PATCH",
      "/api/admin/riders/deliveries/507f1f77bcf86cd799439011/assign",
    ],
    ["GET", "/api/admin/notifications"],
    ["POST", "/api/admin/notifications"],
    ["POST", "/api/admin/notifications/507f1f77bcf86cd799439011/send"],
    ["DELETE", "/api/admin/notifications/507f1f77bcf86cd799439011"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401, `${method} ${path} should return 401`);
  }
});

test("computeRiderDeliveryStats calculates completion rate, active deliveries, and average duration", () => {
  const t0 = new Date("2026-12-12T10:00:00.000Z");
  const t1 = new Date("2026-12-12T10:30:00.000Z");
  const t2 = new Date("2026-12-12T11:00:00.000Z");

  const stats = computeRiderDeliveryStats([
    { status: "delivered", deliveryAssignedAt: t0, deliveredAt: t1 },
    { status: "delivered", deliveryAssignedAt: t0, deliveredAt: t2 },
    { status: "out_for_delivery" },
    { status: "cancelled" },
  ]);

  assert.equal(stats.totalAssigned, 4);
  assert.equal(stats.completedDeliveries, 2);
  assert.equal(stats.activeDeliveries, 1);
  assert.equal(stats.cancelledDeliveries, 1);
  assert.equal(stats.completionRate, 50);
  assert.equal(stats.avgDeliveryMinutes, 45);
});
