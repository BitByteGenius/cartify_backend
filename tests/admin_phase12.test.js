import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key";

const { default: app } = await import("../src/app.js");
const { DEFAULT_CMS_PAGES } = await import("../src/models/cmsPage.model.js");
const {
  REPORT_TYPES,
  rowsToCsv,
  buildSimplePdfBuffer,
} = await import("../src/services/adminReport.service.js");
const { validateSettingsPayload } = await import(
  "../src/controllers/adminSettings.controller.js"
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

test("Admin CMS, Report, and Settings routes reject unauthenticated requests with 401", async () => {
  for (const [method, path] of [
    ["GET", "/api/admin/cms"],
    ["PUT", "/api/admin/cms/about_us"],
    ["GET", "/api/admin/reports/generate?type=vendor_revenue"],
    ["GET", "/api/admin/settings"],
    ["PUT", "/api/admin/settings"],
  ]) {
    const res = await request(method, path, method === "GET" ? undefined : {});
    assert.equal(res.status, 401, `${method} ${path} should return 401`);
  }
});

test("DEFAULT_CMS_PAGES covers all required marketplace legal and support pages", () => {
  const slugs = new Set(DEFAULT_CMS_PAGES.map((p) => p.slug));
  for (const expected of [
    "about_us",
    "privacy_policy",
    "terms_conditions",
    "refund_policy",
    "cancellation_policy",
    "contact_info",
    "faq",
    "help_support",
  ]) {
    assert.ok(slugs.has(expected), `Missing CMS slug ${expected}`);
  }
});

test("CSV and PDF generators produce valid exports for all report types", () => {
  assert.ok(REPORT_TYPES.includes("vendor_revenue"));
  assert.ok(REPORT_TYPES.includes("city_revenue"));
  assert.ok(REPORT_TYPES.includes("settlements"));

  const csv = rowsToCsv(
    ["Vendor", "Note", "Net"],
    [["Patna Fresh Hub", 'Fresh, "Organic"', 12500]]
  );
  assert.match(csv, /^Vendor,Note,Net/);
  assert.match(csv, /"Fresh, ""Organic"""/);

  const pdf = buildSimplePdfBuffer({
    title: "Vendor Revenue Report",
    subtitle: "Period: 30d",
    columns: ["Vendor", "Net"],
    rows: [["Patna Fresh Hub", "12500"]],
  });
  const pdfText = pdf.toString("ascii");
  assert.ok(pdfText.startsWith("%PDF-1.4"));
  assert.ok(pdfText.includes("%%EOF"));
});

test("validateSettingsPayload rejects invalid tax, negative charges, and invalid emails", () => {
  assert.ok(validateSettingsPayload({ taxRate: 150 }).length > 0);
  assert.ok(validateSettingsPayload({ deliveryCharge: -10 }).length > 0);
  assert.ok(validateSettingsPayload({ minOrderAmount: -1 }).length > 0);
  assert.ok(validateSettingsPayload({ contactEmail: "not-an-email" }).length > 0);
  assert.deepEqual(
    validateSettingsPayload({
      marketplaceName: "Cartify",
      contactEmail: "support@cartify.com",
      taxRate: 5,
      deliveryCharge: 25,
      minOrderAmount: 199,
    }),
    []
  );
});
