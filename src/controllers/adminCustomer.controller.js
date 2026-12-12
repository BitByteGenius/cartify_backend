import AuditLog from "../models/auditLog.model.js";
import AuthSession from "../models/authSession.model.js";
import City from "../models/city.model.js";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { recordAuditLog } from "../services/audit.service.js";
import { computeCustomerMetrics } from "../services/adminCustomer.service.js";
import { revokeAllUserSessions } from "../services/tokenSession.service.js";

const getScopedCityIdsForAdmin = (adminUser) => {
  const adminRole = adminUser?.adminProfile?.adminRole || "super_admin";
  if (adminRole === "super_admin") return null;
  const assigned = Array.isArray(adminUser?.adminProfile?.assignedCityIds)
    ? adminUser.adminProfile.assignedCityIds.map(String)
    : [];
  return assigned.length > 0 ? assigned : null;
};

// GET /api/admin/customers
export const getAdminCustomers = asyncHandler(async (req, res) => {
  const filter = { role: "user" };
  const scopedIds = getScopedCityIdsForAdmin(req.user);

  const status = String(req.query.status || "all").toLowerCase();
  if (status === "active") {
    filter.isActive = true;
    filter.isBlocked = { $ne: true };
  } else if (status === "blocked") {
    filter.isBlocked = true;
  }

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [
      { firstName: regex },
      { lastName: regex },
      { email: regex },
      { phoneNumber: regex },
      { "addresses.city": regex },
    ];
  }

  const [customers, orders, cities] = await Promise.all([
    User.find(filter)
      .select(
        "firstName lastName email phoneNumber selectedCityId addresses isActive isBlocked isEmailVerified createdAt"
      )
      .sort({ createdAt: -1 })
      .lean(),
    Order.find()
      .select("userId cityId status totalAmount orderDate createdAt")
      .lean(),
    City.find().select("name code isActive").sort({ name: 1 }).lean(),
  ]);

  const ordersByCustomer = new Map();
  for (const o of orders) {
    const uid = String(o.userId);
    if (!ordersByCustomer.has(uid)) ordersByCustomer.set(uid, []);
    ordersByCustomer.get(uid).push(o);
  }

  const requestedCityId =
    req.query.cityId && String(req.query.cityId).trim()
      ? String(req.query.cityId).trim()
      : null;

  if (requestedCityId && scopedIds && !scopedIds.includes(requestedCityId)) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "You do not have access to customers in this city."
    );
  }

  const citySummaryMap = new Map();
  for (const c of cities) {
    const cid = String(c._id);
    if (scopedIds && !scopedIds.includes(cid)) continue;
    citySummaryMap.set(cid, {
      cityId: cid,
      cityName: c.name,
      code: c.code || "",
      customerCount: 0,
      totalSpending: 0,
    });
  }

  const computedList = [];
  for (const cust of customers) {
    const custOrders = ordersByCustomer.get(String(cust._id)) || [];
    const metrics = computeCustomerMetrics({
      customer: cust,
      orders: custOrders,
      cities,
    });

    const cid = metrics.customer.cityId;
    if (scopedIds && (!cid || !scopedIds.includes(cid))) {
      continue;
    }

    if (cid && citySummaryMap.has(cid)) {
      const entry = citySummaryMap.get(cid);
      entry.customerCount += 1;
      entry.totalSpending =
        Math.round((entry.totalSpending + metrics.stats.totalSpending) * 100) /
        100;
    }

    if (requestedCityId) {
      const matchesPrimary = cid === requestedCityId;
      const orderedInCity = metrics.cityBreakdown.some(
        (b) => b.cityId === requestedCityId
      );
      if (!matchesPrimary && !orderedInCity) continue;
    }

    computedList.push({
      ...metrics.customer,
      ...metrics.stats,
    });
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const total = computedList.length;
  const start = (page - 1) * limit;
  const pagedItems = computedList.slice(start, start + limit);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Customers fetched successfully.",
    data: {
      items: pagedItems,
      citySummary: Array.from(citySummaryMap.values()),
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// GET /api/admin/customers/:id
export const getAdminCustomerById = asyncHandler(async (req, res) => {
  const customer = await User.findOne({ _id: req.params.id, role: "user" })
    .select(
      "firstName lastName email phoneNumber selectedCityId addresses isActive isBlocked isEmailVerified createdAt"
    )
    .lean();

  if (!customer) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Customer not found.");
  }

  const [orders, cities, auditLogs] = await Promise.all([
    Order.find({ userId: customer._id })
      .select("status totalAmount paymentMethod paymentStatus cityId orderDate createdAt")
      .sort({ orderDate: -1 })
      .lean(),
    City.find().select("name code").lean(),
    AuditLog.find({ entityType: "customer", entityId: String(customer._id) })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  const detail = computeCustomerMetrics({
    customer,
    orders,
    cities,
    supportHistory: auditLogs.map((a) => ({
      id: String(a._id),
      action: a.action,
      adminEmail: a.adminEmail,
      note: a.updatedValue?.reason || "",
      createdAt: a.createdAt,
    })),
  });

  const scopedIds = getScopedCityIdsForAdmin(req.user);
  if (
    scopedIds &&
    detail.customer.cityId &&
    !scopedIds.includes(detail.customer.cityId)
  ) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "You do not have access to this customer."
    );
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Customer details fetched successfully.",
    data: detail,
  });
});

// PATCH /api/admin/customers/:id/block
export const toggleAdminCustomerBlock = asyncHandler(async (req, res) => {
  const customer = await User.findOne({ _id: req.params.id, role: "user" });
  if (!customer) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Customer not found.");
  }

  const previousBlocked = Boolean(customer.isBlocked);
  const nextBlocked = Boolean(req.body.isBlocked);
  const reason = String(req.body.reason || "").trim();

  customer.isBlocked = nextBlocked;
  await customer.save();

  if (nextBlocked) {
    await revokeAllUserSessions(customer._id, {
      reason: reason || "Customer blocked by Admin",
      bumpTokenVersion: true,
    });
  }

  await recordAuditLog({
    req,
    action: nextBlocked ? "CUSTOMER_BLOCKED" : "CUSTOMER_UNBLOCKED",
    entityType: "customer",
    entityId: customer._id,
    previousValue: { isBlocked: previousBlocked },
    updatedValue: { isBlocked: nextBlocked, reason },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: nextBlocked
      ? "Customer account blocked."
      : "Customer account unblocked.",
    data: customer.toSafeJSON(),
  });
});
