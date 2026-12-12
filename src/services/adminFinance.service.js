import mongoose from "mongoose";
import City from "../models/city.model.js";
import { getOrCreateMarketplaceSettings } from "../models/marketplaceSettings.model.js";
import Order from "../models/order.model.js";
import Settlement from "../models/settlement.model.js";
import User from "../models/user.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import { recordAuditLog } from "./audit.service.js";
import { createVendorNotification } from "./vendorNotification.service.js";
import { resolveAdminDashboardRange } from "./adminDashboard.service.js";

const EXCLUDED_FROM_REVENUE = new Set(["cancelled", "returned"]);
const OPEN_SETTLEMENT_STATUSES = new Set(["pending", "approved", "processing"]);
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const endOfDay = (d) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

export const runWithOptionalTransaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    const message = String(err?.message || "");
    if (
      message.includes("Transaction numbers are only allowed on a replica set") ||
      message.includes("replica set") ||
      err?.codeName === "IllegalOperation"
    ) {
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

export const resolveEffectiveCommissionSpec = ({
  vendor,
  city,
  settings,
} = {}) => {
  const vp = vendor?.vendorProfile || {};

  // Per-vendor commission decided by Super Admin is always primary when configured.
  const hasVendorSpec =
    vp.useCustomCommission === true ||
    vp.commissionValue !== undefined ||
    vp.commissionRate !== undefined;

  if (hasVendorSpec && vp.useCustomCommission !== false) {
    const type = vp.commissionType === "fixed" ? "fixed" : "percentage";
    const value = Number(vp.commissionValue ?? vp.commissionRate ?? 0);
    return {
      source: "vendor",
      commissionType: type,
      commissionValue: value,
    };
  }

  const cityOverride = city?.commissionOverride;
  if (cityOverride?.isActive) {
    return {
      source: "city",
      commissionType:
        cityOverride.commissionType === "fixed" ? "fixed" : "percentage",
      commissionValue: Number(cityOverride.commissionValue ?? 0),
    };
  }

  const globalSpec = settings?.globalCommission || {};
  return {
    source: "global",
    commissionType:
      globalSpec.commissionType === "fixed" ? "fixed" : "percentage",
    commissionValue: Number(globalSpec.commissionValue ?? 0),
  };
};

export const calculateOrderCommission = ({ orderAmount, spec }) => {
  const amount = Number(orderAmount || 0);
  if (amount <= 0) return 0;
  if (spec?.commissionType === "fixed") {
    return round2(Math.min(Number(spec.commissionValue || 0), amount));
  }
  const pct = Number(spec?.commissionValue ?? 0);
  return round2((amount * pct) / 100);
};

export const computeVendorWeeklyAndMonthlyBreakdown = ({
  orders = [],
  vendor,
  city,
  settings,
  now = new Date(),
  weeks = 8,
  months = 6,
}) => {
  const spec = resolveEffectiveCommissionSpec({ vendor, city, settings });
  const todayStart = startOfDay(now);
  const weekWindowStart = new Date(todayStart);
  weekWindowStart.setDate(weekWindowStart.getDate() - 6);
  const monthWindowStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const thirtyDaysStart = new Date(todayStart);
  thirtyDaysStart.setDate(thirtyDaysStart.getDate() - 29);

  // Build weekly series buckets (oldest -> newest)
  const weeklySeries = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const end = new Date(todayStart);
    end.setDate(end.getDate() - w * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    weeklySeries.push({
      weekLabel:
        w === 0
          ? "This Week"
          : `${start.getDate()} ${MONTH_NAMES[start.getMonth()]} - ${end.getDate()} ${MONTH_NAMES[end.getMonth()]}`,
      startDate: startOfDay(start),
      endDate: endOfDay(end),
      ordersCount: 0,
      grossSales: 0,
      commission: 0,
      netEarnings: 0,
    });
  }

  // Build monthly series buckets (oldest -> newest)
  const monthlySeries = [];
  const monthlyByKey = new Map();
  for (let m = months - 1; m >= 0; m -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const entry = {
      monthKey: key,
      label: `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`,
      ordersCount: 0,
      grossSales: 0,
      commission: 0,
      netEarnings: 0,
    };
    monthlyByKey.set(key, entry);
    monthlySeries.push(entry);
  }

  let weeklyGrossSales = 0;
  let weeklyCommission = 0;
  let weeklyEarnings = 0;
  let weeklyOrdersCount = 0;

  let monthlyGrossSales = 0;
  let monthlyCommission = 0;
  let monthlyEarnings = 0;
  let monthlyOrdersCount = 0;

  let last30DaysEarnings = 0;

  for (const order of orders) {
    const status = String(order.status || "processing").toLowerCase();
    if (EXCLUDED_FROM_REVENUE.has(status)) continue;

    const dt = new Date(order.orderDate || order.createdAt || now);
    const amount = Number(order.totalAmount || 0);
    const commission =
      order.commissionAmount !== undefined &&
      order.commissionAmount !== null &&
      Number(order.commissionAmount) > 0
        ? Number(order.commissionAmount)
        : calculateOrderCommission({ orderAmount: amount, spec });
    const net =
      order.netAmount !== undefined && order.netAmount !== null
        ? Number(order.netAmount)
        : round2(amount - commission);

    if (dt >= weekWindowStart && dt <= endOfDay(now)) {
      weeklyGrossSales += amount;
      weeklyCommission += commission;
      weeklyEarnings += net;
      weeklyOrdersCount += 1;
    }

    if (dt >= monthWindowStart && dt <= endOfDay(now)) {
      monthlyGrossSales += amount;
      monthlyCommission += commission;
      monthlyEarnings += net;
      monthlyOrdersCount += 1;
    }

    if (dt >= thirtyDaysStart && dt <= endOfDay(now)) {
      last30DaysEarnings += net;
    }

    for (const bucket of weeklySeries) {
      if (dt >= bucket.startDate && dt <= bucket.endDate) {
        bucket.ordersCount += 1;
        bucket.grossSales = round2(bucket.grossSales + amount);
        bucket.commission = round2(bucket.commission + commission);
        bucket.netEarnings = round2(bucket.netEarnings + net);
        break;
      }
    }

    const mKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    const mBucket = monthlyByKey.get(mKey);
    if (mBucket) {
      mBucket.ordersCount += 1;
      mBucket.grossSales = round2(mBucket.grossSales + amount);
      mBucket.commission = round2(mBucket.commission + commission);
      mBucket.netEarnings = round2(mBucket.netEarnings + net);
    }
  }

  return {
    weeklyGrossSales: round2(weeklyGrossSales),
    weeklyCommission: round2(weeklyCommission),
    weeklyEarnings: round2(weeklyEarnings),
    weeklyOrdersCount,
    monthlyGrossSales: round2(monthlyGrossSales),
    monthlyCommission: round2(monthlyCommission),
    monthlyEarnings: round2(monthlyEarnings),
    monthlyOrdersCount,
    last30DaysEarnings: round2(last30DaysEarnings),
    weeklySeries: weeklySeries.map((b) => ({
      weekLabel: b.weekLabel,
      startDate: b.startDate.toISOString(),
      endDate: b.endDate.toISOString(),
      ordersCount: b.ordersCount,
      grossSales: b.grossSales,
      commission: b.commission,
      netEarnings: b.netEarnings,
    })),
    monthlySeries,
  };
};

export const computeVendorAvailableLedger = ({
  orders = [],
  settlements = [],
  vendor,
  city,
  settings,
  now = new Date(),
}) => {
  const spec = resolveEffectiveCommissionSpec({ vendor, city, settings });
  let grossSales = 0;
  let marketplaceCommission = 0;
  let netEarnings = 0;
  let refunds = 0;
  let deliveredUnsettledNet = 0;
  let validOrdersCount = 0;
  const eligibleOrderIds = [];

  for (const order of orders) {
    const status = String(order.status || "processing").toLowerCase();
    const paymentStatus = String(order.paymentStatus || "pending").toLowerCase();
    const amount = Number(order.totalAmount || 0);

    if (EXCLUDED_FROM_REVENUE.has(status)) {
      if (paymentStatus === "refunded" || paymentStatus === "paid") {
        refunds += amount;
      }
      continue;
    }

    validOrdersCount += 1;
    const commission =
      order.commissionAmount !== undefined &&
      order.commissionAmount !== null &&
      Number(order.commissionAmount) > 0
        ? Number(order.commissionAmount)
        : calculateOrderCommission({ orderAmount: amount, spec });
    const net =
      order.netAmount !== undefined && order.netAmount !== null
        ? Number(order.netAmount)
        : round2(amount - commission);

    grossSales += amount;
    marketplaceCommission += commission;
    netEarnings += net;

    if (status === "delivered" && order.settlementStatus !== "settled") {
      deliveredUnsettledNet += net;
      eligibleOrderIds.push(order._id);
    }
  }

  let paidSettlement = 0;
  let openSettlement = 0;

  for (const s of settlements) {
    const st = String(s.status || "").toLowerCase();
    const amt = Number(s.amount || 0);
    if (st === "paid") {
      paidSettlement += amt;
    } else if (OPEN_SETTLEMENT_STATUSES.has(st)) {
      openSettlement += amt;
    }
  }

  const availableForSettlement = Math.max(
    round2(deliveredUnsettledNet - openSettlement),
    0
  );

  const periodic = computeVendorWeeklyAndMonthlyBreakdown({
    orders,
    vendor,
    city,
    settings,
    now,
  });

  return {
    spec,
    validOrdersCount,
    grossSales: round2(grossSales),
    marketplaceCommission: round2(marketplaceCommission),
    netEarnings: round2(netEarnings),
    refunds: round2(refunds),
    deliveredUnsettledNet: round2(deliveredUnsettledNet),
    paidSettlement: round2(paidSettlement),
    openSettlement: round2(openSettlement),
    availableForSettlement,
    eligibleOrderIds,
    ...periodic,
  };
};

export const getAdminFinanceSummary = async ({
  period = "30d",
  from,
  to,
  cityId,
  vendorId,
  search = "",
} = {}) => {
  const settings = await getOrCreateMarketplaceSettings();
  const taxRate = Number(settings.taxRate || 0);
  const now = new Date();

  const orderFilter = {};
  const settlementFilter = {};

  if (String(period).toLowerCase() !== "all") {
    const range = resolveAdminDashboardRange({ preset: period, from, to, now });
    orderFilter.orderDate = {
      $gte: range.startDate,
      $lte: range.endDate,
    };
    settlementFilter.settlementDate = {
      $gte: range.startDate,
      $lte: range.endDate,
    };
  }

  if (cityId && mongoose.isValidObjectId(cityId)) {
    orderFilter.cityId = cityId;
    settlementFilter.cityId = cityId;
  }
  if (vendorId && mongoose.isValidObjectId(vendorId)) {
    orderFilter.vendorId = vendorId;
    settlementFilter.vendorId = vendorId;
  }

  const [
    orders,
    periodSettlements,
    allOrdersForBalances,
    allSettlements,
    vendors,
    cities,
  ] = await Promise.all([
    Order.find(orderFilter)
      .populate("userId", "firstName lastName email")
      .populate("vendorId", "firstName lastName vendorProfile email")
      .populate("cityId", "name code")
      .sort({ orderDate: -1 })
      .lean(),
    Settlement.find(settlementFilter).sort({ settlementDate: -1 }).lean(),
    Order.find(
      vendorId && mongoose.isValidObjectId(vendorId)
        ? { vendorId }
        : cityId && mongoose.isValidObjectId(cityId)
        ? { cityId }
        : {}
    ).lean(),
    Settlement.find(
      vendorId && mongoose.isValidObjectId(vendorId)
        ? { vendorId }
        : cityId && mongoose.isValidObjectId(cityId)
        ? { cityId }
        : {}
    ).lean(),
    User.find({ role: "vendor" })
      .select("firstName lastName email assignedCity vendorProfile isActive")
      .populate("assignedCity", "name code commissionOverride")
      .lean(),
    City.find().lean(),
  ]);

  const cityById = new Map(cities.map((c) => [String(c._id), c]));
  const vendorById = new Map(vendors.map((v) => [String(v._id), v]));

  let totalGrossSales = 0;
  let marketplaceCommission = 0;
  let vendorEarnings = 0;
  let deliveryCharges = 0;
  let discountsGiven = 0;
  let taxes = 0;
  let refunds = 0;
  let pendingOrderPayments = 0;
  let validOrdersCount = 0;

  const cityStatsMap = new Map();
  for (const c of cities) {
    cityStatsMap.set(String(c._id), {
      cityId: String(c._id),
      cityName: c.name,
      code: c.code,
      ordersCount: 0,
      grossSales: 0,
      marketplaceCommission: 0,
      vendorEarnings: 0,
      deliveryCharges: 0,
      refunds: 0,
      paidSettlements: 0,
      pendingSettlements: 0,
    });
  }

  const recentTransactions = [];

  for (const order of orders) {
    const id = String(order._id);
    const status = String(order.status || "processing").toLowerCase();
    const paymentStatus = String(order.paymentStatus || "pending").toLowerCase();
    const amount = Number(order.totalAmount || 0);
    const cId = order.cityId ? String(order.cityId._id || order.cityId) : "";
    const vId = order.vendorId ? String(order.vendorId._id || order.vendorId) : "";
    const vendor = vendorById.get(vId);
    const city = cityById.get(cId);

    const cityBucket = cId ? cityStatsMap.get(cId) : null;

    if (EXCLUDED_FROM_REVENUE.has(status)) {
      if (paymentStatus === "refunded" || paymentStatus === "paid") {
        refunds += amount;
        if (cityBucket) cityBucket.refunds += amount;
      }
      continue;
    }

    validOrdersCount += 1;
    const spec = resolveEffectiveCommissionSpec({ vendor, city, settings });
    const commission =
      order.commissionAmount !== undefined &&
      order.commissionAmount !== null &&
      Number(order.commissionAmount) > 0
        ? Number(order.commissionAmount)
        : calculateOrderCommission({ orderAmount: amount, spec });
    const net =
      order.netAmount !== undefined && order.netAmount !== null
        ? Number(order.netAmount)
        : round2(amount - commission);
    const delivery = Number(order.deliveryCharge || 0);
    const discount = Number(order.discountAmount || 0);
    const orderTax =
      order.taxAmount !== undefined && order.taxAmount !== null
        ? Number(order.taxAmount)
        : round2((amount * taxRate) / 100);

    totalGrossSales += amount;
    marketplaceCommission += commission;
    vendorEarnings += net;
    deliveryCharges += delivery;
    discountsGiven += discount;
    taxes += orderTax;

    if (paymentStatus === "pending") {
      pendingOrderPayments += amount;
    }

    if (cityBucket) {
      cityBucket.ordersCount += 1;
      cityBucket.grossSales += amount;
      cityBucket.marketplaceCommission += commission;
      cityBucket.vendorEarnings += net;
      cityBucket.deliveryCharges += delivery;
    }

    if (recentTransactions.length < 30) {
      recentTransactions.push({
        orderId: id,
        shortOrderId: `#${id.slice(-8).toUpperCase()}`,
        orderDate: order.orderDate || order.createdAt,
        cityName: order.cityId?.name || city?.name || "Unassigned",
        vendorName:
          order.vendorId?.vendorProfile?.businessName ||
          vendor?.vendorProfile?.businessName ||
          "Unassigned",
        customerName: order.userId
          ? `${order.userId.firstName || ""} ${order.userId.lastName || ""}`.trim() ||
            order.userId.email
          : "Customer",
        grossAmount: round2(amount),
        commissionAmount: round2(commission),
        vendorNetAmount: round2(net),
        deliveryCharge: round2(delivery),
        status,
        paymentStatus,
        paymentMethod: order.paymentMethod || "",
      });
    }
  }

  let completedSettlements = 0;
  let completedSettlementsCount = 0;
  let pendingSettlements = 0;
  let pendingSettlementsCount = 0;

  for (const s of periodSettlements) {
    const amt = Number(s.amount || 0);
    const st = String(s.status || "").toLowerCase();
    const bucket = cityStatsMap.get(String(s.cityId));
    if (st === "paid") {
      completedSettlements += amt;
      completedSettlementsCount += 1;
      if (bucket) bucket.paidSettlements += amt;
    } else if (OPEN_SETTLEMENT_STATUSES.has(st)) {
      pendingSettlements += amt;
      pendingSettlementsCount += 1;
      if (bucket) bucket.pendingSettlements += amt;
    }
  }

  const ordersByVendor = new Map();
  for (const o of allOrdersForBalances) {
    if (!o.vendorId) continue;
    const k = String(o.vendorId);
    if (!ordersByVendor.has(k)) ordersByVendor.set(k, []);
    ordersByVendor.get(k).push(o);
  }

  const settlementsByVendor = new Map();
  for (const s of allSettlements) {
    const k = String(s.vendorId);
    if (!settlementsByVendor.has(k)) settlementsByVendor.set(k, []);
    settlementsByVendor.get(k).push(s);
  }

  let unsettledVendorBalance = 0;
  let totalVendorWeeklyEarnings = 0;
  let totalVendorMonthlyEarnings = 0;
  const vendorBalances = [];
  const searchLower = String(search || "").trim().toLowerCase();

  for (const v of vendors) {
    const vid = String(v._id);
    if (vendorId && mongoose.isValidObjectId(vendorId) && vid !== String(vendorId)) {
      continue;
    }
    const vCityId = v.assignedCity?._id
      ? String(v.assignedCity._id)
      : v.assignedCity
      ? String(v.assignedCity)
      : "";
    if (cityId && mongoose.isValidObjectId(cityId) && vCityId !== String(cityId)) {
      continue;
    }
    const vCity = vCityId ? cityById.get(vCityId) || v.assignedCity : null;
    const ledger = computeVendorAvailableLedger({
      orders: ordersByVendor.get(vid) || [],
      settlements: settlementsByVendor.get(vid) || [],
      vendor: v,
      city: vCity,
      settings,
      now,
    });

    const bName = v.vendorProfile?.businessName || v.email;
    const vName = `${v.firstName || ""} ${v.lastName || ""}`.trim() || v.email;
    if (
      searchLower &&
      !bName.toLowerCase().includes(searchLower) &&
      !vName.toLowerCase().includes(searchLower) &&
      !(v.email || "").toLowerCase().includes(searchLower) &&
      !(vCity?.name || "").toLowerCase().includes(searchLower)
    ) {
      continue;
    }

    unsettledVendorBalance += ledger.availableForSettlement;
    totalVendorWeeklyEarnings += ledger.weeklyEarnings;
    totalVendorMonthlyEarnings += ledger.monthlyEarnings;

    vendorBalances.push({
      vendorId: vid,
      vendorName: vName,
      businessName: bName,
      email: v.email,
      cityId: vCityId || null,
      cityName: vCity?.name || "Unassigned",
      commissionSource: ledger.spec.source,
      commissionType: ledger.spec.commissionType,
      commissionValue: ledger.spec.commissionValue,
      weeklyEarnings: ledger.weeklyEarnings,
      weeklyGrossSales: ledger.weeklyGrossSales,
      weeklyCommission: ledger.weeklyCommission,
      weeklyOrdersCount: ledger.weeklyOrdersCount,
      monthlyEarnings: ledger.monthlyEarnings,
      monthlyGrossSales: ledger.monthlyGrossSales,
      monthlyCommission: ledger.monthlyCommission,
      monthlyOrdersCount: ledger.monthlyOrdersCount,
      last30DaysEarnings: ledger.last30DaysEarnings,
      grossSales: ledger.grossSales,
      marketplaceCommission: ledger.marketplaceCommission,
      netEarnings: ledger.netEarnings,
      paidSettlement: ledger.paidSettlement,
      openSettlement: ledger.openSettlement,
      availableForSettlement: ledger.availableForSettlement,
      eligibleOrdersCount: ledger.eligibleOrderIds.length,
    });
  }

  vendorBalances.sort(
    (a, b) =>
      b.availableForSettlement - a.availableForSettlement ||
      b.monthlyEarnings - a.monthlyEarnings ||
      b.grossSales - a.grossSales
  );

  const cityBreakdown = [...cityStatsMap.values()]
    .filter((c) => !cityId || c.cityId === String(cityId))
    .map((c) => ({
      ...c,
      grossSales: round2(c.grossSales),
      marketplaceCommission: round2(c.marketplaceCommission),
      vendorEarnings: round2(c.vendorEarnings),
      deliveryCharges: round2(c.deliveryCharges),
      refunds: round2(c.refunds),
      paidSettlements: round2(c.paidSettlements),
      pendingSettlements: round2(c.pendingSettlements),
    }))
    .sort((a, b) => b.grossSales - a.grossSales);

  return {
    summary: {
      totalGrossSales: round2(totalGrossSales),
      marketplaceRevenue: round2(totalGrossSales),
      vendorEarnings: round2(vendorEarnings),
      totalVendorWeeklyEarnings: round2(totalVendorWeeklyEarnings),
      totalVendorMonthlyEarnings: round2(totalVendorMonthlyEarnings),
      marketplaceCommission: round2(marketplaceCommission),
      deliveryCharges: round2(deliveryCharges),
      discountsGiven: round2(discountsGiven),
      taxes: round2(taxes),
      taxRate,
      refunds: round2(refunds),
      pendingPayments: round2(pendingOrderPayments + pendingSettlements),
      pendingOrderPayments: round2(pendingOrderPayments),
      completedSettlements: round2(completedSettlements),
      completedSettlementsCount,
      pendingSettlements: round2(pendingSettlements),
      pendingSettlementsCount,
      unsettledVendorBalance: round2(unsettledVendorBalance),
      validOrdersCount,
    },
    globalCommission: {
      commissionType: settings.globalCommission?.commissionType || "percentage",
      commissionValue: Number(settings.globalCommission?.commissionValue ?? 0),
    },
    cityBreakdown,
    vendorBalances,
    recentTransactions,
  };
};

export const getVendorFinanceDetail = async ({
  vendorId,
  weeks = 8,
  months = 6,
} = {}) => {
  const vendor = await User.findOne({ _id: vendorId, role: "vendor" })
    .select("firstName lastName email phoneNumber assignedCity vendorProfile isActive")
    .populate("assignedCity", "name code commissionOverride")
    .lean();

  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  const settings = await getOrCreateMarketplaceSettings();
  const [orders, settlements] = await Promise.all([
    Order.find({ vendorId: vendor._id })
      .populate("userId", "firstName lastName email")
      .sort({ orderDate: -1 })
      .lean(),
    Settlement.find({ vendorId: vendor._id })
      .sort({ settlementDate: -1, createdAt: -1 })
      .lean(),
  ]);

  const now = new Date();
  const ledger = computeVendorAvailableLedger({
    orders,
    settlements,
    vendor,
    city: vendor.assignedCity || null,
    settings,
    now,
  });

  const periodData = computeVendorWeeklyAndMonthlyBreakdown({
    orders,
    vendor,
    city: vendor.assignedCity || null,
    settings,
    now,
    weeks,
    months,
  });

  const recentTransactions = orders.slice(0, 40).map((order) => {
    const id = String(order._id);
    const status = String(order.status || "processing").toLowerCase();
    const amount = Number(order.totalAmount || 0);
    const commission = EXCLUDED_FROM_REVENUE.has(status)
      ? 0
      : order.commissionAmount !== undefined &&
          order.commissionAmount !== null &&
          Number(order.commissionAmount) > 0
        ? Number(order.commissionAmount)
        : calculateOrderCommission({ orderAmount: amount, spec: ledger.spec });
    const net = EXCLUDED_FROM_REVENUE.has(status)
      ? 0
      : order.netAmount !== undefined && order.netAmount !== null
        ? Number(order.netAmount)
        : round2(amount - commission);

    return {
      orderId: id,
      shortOrderId: `#${id.slice(-8).toUpperCase()}`,
      orderDate: order.orderDate || order.createdAt,
      cityName: vendor.assignedCity?.name || "Unassigned",
      vendorName: vendor.vendorProfile?.businessName || vendor.email,
      customerName: order.userId
        ? `${order.userId.firstName || ""} ${order.userId.lastName || ""}`.trim() ||
          order.userId.email
        : "Customer",
      grossAmount: round2(amount),
      commissionAmount: round2(commission),
      vendorNetAmount: round2(net),
      deliveryCharge: round2(order.deliveryCharge || 0),
      status,
      paymentStatus: String(order.paymentStatus || "pending").toLowerCase(),
      paymentMethod: order.paymentMethod || "",
    };
  });

  const formattedSettlements = settlements.map((s) => ({
    id: String(s._id),
    settlementNumber: s.settlementNumber,
    vendorId: String(s.vendorId),
    vendorName: vendor.vendorProfile?.businessName || vendor.email,
    cityId: String(s.cityId),
    cityName: vendor.assignedCity?.name || "City",
    cityCode: vendor.assignedCity?.code || "",
    amount: round2(s.amount),
    status: s.status,
    paymentMethod: s.paymentMethod || "Bank Transfer",
    referenceId: s.referenceId || "",
    settlementDate: s.settlementDate || s.createdAt,
    ordersCount: Array.isArray(s.orderIds) ? s.orderIds.length : 0,
    notes: s.notes || "",
  }));

  const bank = vendor.vendorProfile?.bankDetails || {};
  const maskedAccount = bank.accountNumber
    ? `****${String(bank.accountNumber).slice(-4)}`
    : "";

  return {
    vendor: {
      vendorId: String(vendor._id),
      businessName: vendor.vendorProfile?.businessName || vendor.email,
      vendorName:
        `${vendor.firstName || ""} ${vendor.lastName || ""}`.trim() || vendor.email,
      email: vendor.email,
      phoneNumber: vendor.phoneNumber || "",
      cityId: vendor.assignedCity?._id ? String(vendor.assignedCity._id) : null,
      cityName: vendor.assignedCity?.name || "Unassigned",
      cityCode: vendor.assignedCity?.code || "",
      commissionType: ledger.spec.commissionType,
      commissionValue: ledger.spec.commissionValue,
      bankSummary: bank.bankName
        ? `${bank.bankName} ${maskedAccount}`.trim()
        : bank.upiId || "Bank details pending",
    },
    summary: {
      weeklyEarnings: ledger.weeklyEarnings,
      weeklyGrossSales: ledger.weeklyGrossSales,
      weeklyCommission: ledger.weeklyCommission,
      weeklyOrdersCount: ledger.weeklyOrdersCount,
      monthlyEarnings: ledger.monthlyEarnings,
      monthlyGrossSales: ledger.monthlyGrossSales,
      monthlyCommission: ledger.monthlyCommission,
      monthlyOrdersCount: ledger.monthlyOrdersCount,
      last30DaysEarnings: ledger.last30DaysEarnings,
      grossSales: ledger.grossSales,
      marketplaceCommission: ledger.marketplaceCommission,
      netEarnings: ledger.netEarnings,
      refunds: ledger.refunds,
      paidSettlement: ledger.paidSettlement,
      openSettlement: ledger.openSettlement,
      availableForSettlement: ledger.availableForSettlement,
      validOrdersCount: ledger.validOrdersCount,
    },
    weeklySeries: periodData.weeklySeries,
    monthlySeries: periodData.monthlySeries,
    transactions: recentTransactions,
    settlements: formattedSettlements,
  };
};

export const getCommissionOverview = async () => {
  const [settings, cities, vendors] = await Promise.all([
    getOrCreateMarketplaceSettings(),
    City.find().sort({ name: 1 }).lean(),
    User.find({ role: "vendor" })
      .select("firstName lastName email assignedCity vendorProfile isActive")
      .populate("assignedCity", "name code commissionOverride")
      .sort({ "vendorProfile.businessName": 1 })
      .lean(),
  ]);

  const vendorCountsByCity = new Map();
  for (const v of vendors) {
    const cid = v.assignedCity?._id
      ? String(v.assignedCity._id)
      : v.assignedCity
      ? String(v.assignedCity)
      : "";
    if (cid) {
      vendorCountsByCity.set(cid, (vendorCountsByCity.get(cid) || 0) + 1);
    }
  }

  return {
    globalCommission: {
      commissionType: settings.globalCommission?.commissionType || "percentage",
      commissionValue: Number(settings.globalCommission?.commissionValue ?? 0),
    },
    cities: cities.map((c) => ({
      id: String(c._id),
      name: c.name,
      code: c.code,
      state: c.state,
      isActive: c.isActive,
      vendorCount: vendorCountsByCity.get(String(c._id)) || 0,
      commissionOverride: c.commissionOverride
        ? {
            isActive: Boolean(c.commissionOverride.isActive),
            commissionType: c.commissionOverride.commissionType || "percentage",
            commissionValue: Number(c.commissionOverride.commissionValue ?? 0),
          }
        : { isActive: false, commissionType: "percentage", commissionValue: 0 },
    })),
    vendors: vendors.map((v) => {
      const city = v.assignedCity || null;
      const spec = resolveEffectiveCommissionSpec({ vendor: v, city, settings });
      return {
        id: String(v._id),
        businessName: v.vendorProfile?.businessName || v.email,
        vendorName: `${v.firstName || ""} ${v.lastName || ""}`.trim() || v.email,
        email: v.email,
        cityId: city?._id ? String(city._id) : null,
        cityName: city?.name || "Unassigned",
        useCustomCommission: v.vendorProfile?.useCustomCommission !== false,
        commissionType: v.vendorProfile?.commissionType || "percentage",
        commissionValue: Number(
          v.vendorProfile?.commissionValue ?? v.vendorProfile?.commissionRate ?? 0
        ),
        effectiveSource: spec.source,
        effectiveCommissionType: spec.commissionType,
        effectiveCommissionValue: spec.commissionValue,
      };
    }),
  };
};

export const validateCommissionPayload = ({ commissionType, commissionValue }) => {
  const type = commissionType === "fixed" ? "fixed" : "percentage";
  const value = Number(commissionValue);
  if (!Number.isFinite(value) || value < 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Commission value must be a non-negative number."
    );
  }
  if (type === "percentage" && value > 100) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Percentage commission cannot exceed 100%."
    );
  }
  return { commissionType: type, commissionValue: round2(value) };
};

export const updateGlobalCommission = async ({
  commissionType,
  commissionValue,
  admin,
  req,
}) => {
  const validated = validateCommissionPayload({
    commissionType,
    commissionValue,
  });
  const settings = await getOrCreateMarketplaceSettings();
  const previousValue = { ...settings.globalCommission?.toObject?.() };

  settings.globalCommission = validated;
  settings.updatedBy = admin._id;
  await settings.save();

  await recordAuditLog({
    adminId: admin._id,
    action: "commission.global.update",
    entityType: "settings",
    entityId: String(settings._id),
    previousValue,
    updatedValue: validated,
    req,
  });

  return settings.globalCommission;
};

export const updateCityCommission = async ({
  cityId,
  isActive = true,
  commissionType = "percentage",
  commissionValue = 0,
  admin,
  req,
}) => {
  const city = await City.findById(cityId);
  if (!city) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "City not found.");
  }

  const previousValue = city.commissionOverride
    ? { ...city.commissionOverride.toObject?.() }
    : null;

  if (!isActive) {
    city.commissionOverride = {
      isActive: false,
      commissionType: city.commissionOverride?.commissionType || "percentage",
      commissionValue: Number(city.commissionOverride?.commissionValue ?? 0),
    };
  } else {
    const validated = validateCommissionPayload({
      commissionType,
      commissionValue,
    });
    city.commissionOverride = {
      isActive: true,
      ...validated,
    };
  }

  await city.save();

  await recordAuditLog({
    adminId: admin._id,
    action: "commission.city.update",
    entityType: "city",
    entityId: String(city._id),
    previousValue,
    updatedValue: city.commissionOverride,
    req,
  });

  return city;
};

export const updateVendorCommission = async ({
  vendorId,
  useCustomCommission = true,
  commissionType = "percentage",
  commissionValue,
  admin,
  req,
}) => {
  const vendor = await User.findOne({ _id: vendorId, role: "vendor" });
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  const previousValue = {
    useCustomCommission: vendor.vendorProfile?.useCustomCommission ?? true,
    commissionType: vendor.vendorProfile?.commissionType ?? "percentage",
    commissionValue: vendor.vendorProfile?.commissionValue ?? 0,
    commissionRate: vendor.vendorProfile?.commissionRate ?? 0,
  };

  if (!useCustomCommission) {
    vendor.vendorProfile.useCustomCommission = false;
  } else {
    const validated = validateCommissionPayload({
      commissionType,
      commissionValue,
    });
    vendor.vendorProfile.useCustomCommission = true;
    vendor.vendorProfile.commissionType = validated.commissionType;
    vendor.vendorProfile.commissionValue = validated.commissionValue;
    if (validated.commissionType === "percentage") {
      vendor.vendorProfile.commissionRate = validated.commissionValue;
    }
  }

  await vendor.save();

  await recordAuditLog({
    adminId: admin._id,
    action: "commission.vendor.update",
    entityType: "vendor",
    entityId: String(vendor._id),
    previousValue,
    updatedValue: {
      useCustomCommission: vendor.vendorProfile.useCustomCommission,
      commissionType: vendor.vendorProfile.commissionType,
      commissionValue: vendor.vendorProfile.commissionValue,
      commissionRate: vendor.vendorProfile.commissionRate,
    },
    req,
  });

  return vendor;
};

export const listSettlements = async ({
  page = 1,
  limit = 20,
  status,
  cityId,
  vendorId,
  search,
  from,
  to,
} = {}) => {
  const safePage = Math.max(Number(page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const filter = {};
  if (status && status !== "all") {
    filter.status = String(status).toLowerCase();
  }
  if (cityId && mongoose.isValidObjectId(cityId)) {
    filter.cityId = cityId;
  }
  if (vendorId && mongoose.isValidObjectId(vendorId)) {
    filter.vendorId = vendorId;
  }
  if (from || to) {
    filter.settlementDate = {};
    if (from) filter.settlementDate.$gte = new Date(from);
    if (to) filter.settlementDate.$lte = new Date(to);
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(String(search).trim(), "i");
    const matchedVendors = await User.find({
      role: "vendor",
      $or: [
        { "vendorProfile.businessName": rx },
        { firstName: rx },
        { lastName: rx },
        { email: rx },
      ],
    })
      .select("_id")
      .lean();
    const matchedIds = matchedVendors.map((v) => v._id);
    filter.$or = [
      { settlementNumber: rx },
      { referenceId: rx },
      ...(matchedIds.length > 0 ? [{ vendorId: { $in: matchedIds } }] : []),
    ];
  }

  const [total, items] = await Promise.all([
    Settlement.countDocuments(filter),
    Settlement.find(filter)
      .populate("vendorId", "firstName lastName email vendorProfile")
      .populate("cityId", "name code")
      .populate("createdBy", "firstName lastName email")
      .populate("approvedBy", "firstName lastName email")
      .populate("paidBy", "firstName lastName email")
      .sort({ settlementDate: -1, createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
  ]);

  const formatted = items.map((s) => ({
    id: String(s._id),
    settlementNumber: s.settlementNumber,
    vendorId: s.vendorId?._id ? String(s.vendorId._id) : String(s.vendorId || ""),
    vendorName: s.vendorId
      ? s.vendorId.vendorProfile?.businessName ||
        `${s.vendorId.firstName || ""} ${s.vendorId.lastName || ""}`.trim() ||
        s.vendorId.email
      : "Vendor",
    vendorEmail: s.vendorId?.email || "",
    cityId: s.cityId?._id ? String(s.cityId._id) : String(s.cityId || ""),
    cityName: s.cityId?.name || "City",
    cityCode: s.cityId?.code || "",
    amount: round2(s.amount),
    status: s.status,
    paymentMethod: s.paymentMethod || "Bank Transfer",
    referenceId: s.referenceId || "",
    settlementDate: s.settlementDate || s.createdAt,
    orderIds: Array.isArray(s.orderIds) ? s.orderIds.map((oid) => String(oid)) : [],
    ordersCount: Array.isArray(s.orderIds) ? s.orderIds.length : 0,
    notes: s.notes || "",
    approvedAt: s.approvedAt || null,
    paidAt: s.paidAt || null,
    createdAt: s.createdAt,
  }));

  return {
    items: formatted,
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    },
  };
};

export const createSettlementRecord = async ({
  vendorId,
  amount,
  paymentMethod = "Bank Transfer",
  orderIds = [],
  notes = "",
  admin,
  req,
}) => {
  if (!vendorId || !mongoose.isValidObjectId(vendorId)) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Valid vendorId is required.");
  }

  const vendor = await User.findOne({ _id: vendorId, role: "vendor" })
    .populate("assignedCity", "name code commissionOverride")
    .lean();
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }
  if (!vendor.assignedCity) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Cannot create settlement for a vendor without an assigned city."
    );
  }

  const parsedAmount = round2(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Settlement amount must be greater than zero."
    );
  }

  const [vendorOrders, vendorSettlements, settings] = await Promise.all([
    Order.find({ vendorId: vendor._id }).lean(),
    Settlement.find({ vendorId: vendor._id }).lean(),
    getOrCreateMarketplaceSettings(),
  ]);

  const ledger = computeVendorAvailableLedger({
    orders: vendorOrders,
    settlements: vendorSettlements,
    vendor,
    city: vendor.assignedCity,
    settings,
  });

  if (parsedAmount > ledger.availableForSettlement) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Settlement amount (₹${parsedAmount}) exceeds vendor available unsettled balance (₹${ledger.availableForSettlement}).`
    );
  }

  let linkedOrderIds = [];
  if (Array.isArray(orderIds) && orderIds.length > 0) {
    const eligibleSet = new Set(ledger.eligibleOrderIds.map((id) => String(id)));
    for (const rawId of orderIds) {
      if (!eligibleSet.has(String(rawId))) {
        throw new ApiError(
          HTTP_STATUS.BAD_REQUEST,
          `Order ${rawId} is not an eligible unsettled delivered order for this vendor.`
        );
      }
    }
    linkedOrderIds = orderIds;
  } else {
    linkedOrderIds = ledger.eligibleOrderIds;
  }

  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = String(Date.now()).slice(-5);
  const settlementNumber = `STL-${dateTag}-${suffix}-${Math.floor(100 + Math.random() * 900)}`;

  const created = await Settlement.create({
    settlementNumber,
    vendorId: vendor._id,
    cityId: vendor.assignedCity._id || vendor.assignedCity,
    amount: parsedAmount,
    status: "pending",
    paymentMethod: String(paymentMethod || "Bank Transfer").trim(),
    notes: String(notes || "").trim(),
    orderIds: linkedOrderIds,
    createdBy: admin._id,
  });

  await createVendorNotification({
    vendorId: vendor._id,
    cityId: vendor.assignedCity._id || vendor.assignedCity,
    type: "settlement_update",
    title: "New Settlement Initiated",
    message: `Settlement ${settlementNumber} for ₹${parsedAmount} has been initiated and is pending approval.`,
    referenceId: String(created._id),
  });

  await recordAuditLog({
    adminId: admin._id,
    action: "settlement.create",
    entityType: "settlement",
    entityId: String(created._id),
    previousValue: null,
    updatedValue: {
      settlementNumber,
      vendorId: String(vendor._id),
      cityId: String(vendor.assignedCity._id || vendor.assignedCity),
      amount: parsedAmount,
      status: "pending",
    },
    req,
  });

  return created;
};

export const approveSettlementRecord = async ({
  settlementId,
  notes,
  admin,
  req,
}) => {
  const settlement = await Settlement.findById(settlementId);
  if (!settlement) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Settlement record not found.");
  }

  if (settlement.status === "paid") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Completed paid settlement records cannot be modified."
    );
  }
  if (settlement.status !== "pending") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      `Only pending settlements can be approved (current status: ${settlement.status}).`
    );
  }

  const previousStatus = settlement.status;
  settlement.status = "approved";
  settlement.approvedBy = admin._id;
  settlement.approvedAt = new Date();
  if (notes !== undefined && String(notes).trim()) {
    settlement.notes = String(notes).trim();
  }
  await settlement.save();

  await createVendorNotification({
    vendorId: settlement.vendorId,
    cityId: settlement.cityId,
    type: "settlement_update",
    title: "Settlement Approved",
    message: `Settlement ${settlement.settlementNumber} (₹${settlement.amount}) has been approved for payout.`,
    referenceId: String(settlement._id),
  });

  await recordAuditLog({
    adminId: admin._id,
    action: "settlement.approve",
    entityType: "settlement",
    entityId: String(settlement._id),
    previousValue: { status: previousStatus },
    updatedValue: { status: "approved" },
    req,
  });

  return settlement;
};

export const markSettlementPaidRecord = async ({
  settlementId,
  referenceId,
  paymentMethod,
  notes,
  admin,
  req,
}) => {
  const cleanRef = String(referenceId || "").trim();
  if (!cleanRef) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Payment transaction referenceId is required to mark settlement as paid."
    );
  }

  const settlement = await Settlement.findById(settlementId);
  if (!settlement) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Settlement record not found.");
  }
  if (settlement.status === "paid") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Completed paid settlement records cannot be modified."
    );
  }
  if (settlement.status === "failed") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Failed settlement records cannot be marked as paid."
    );
  }

  const previousSnapshot = {
    status: settlement.status,
    referenceId: settlement.referenceId,
  };

  await runWithOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    const target = await Settlement.findById(settlementId, null, opts);
    if (!target || target.status === "paid") {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Completed paid settlement records cannot be modified."
      );
    }

    target.status = "paid";
    target.referenceId = cleanRef;
    if (paymentMethod && String(paymentMethod).trim()) {
      target.paymentMethod = String(paymentMethod).trim();
    }
    if (notes !== undefined && String(notes).trim()) {
      target.notes = String(notes).trim();
    }
    target.paidBy = admin._id;
    target.paidAt = new Date();
    target.settlementDate = new Date();
    await target.save(opts);

    if (Array.isArray(target.orderIds) && target.orderIds.length > 0) {
      await Order.updateMany(
        { _id: { $in: target.orderIds }, vendorId: target.vendorId },
        { $set: { settlementStatus: "settled" } },
        opts
      );
    }
  });

  const updated = await Settlement.findById(settlementId);

  await createVendorNotification({
    vendorId: updated.vendorId,
    cityId: updated.cityId,
    type: "settlement_update",
    title: "Settlement Paid",
    message: `Settlement ${updated.settlementNumber} for ₹${updated.amount} has been paid (Ref: ${cleanRef}).`,
    referenceId: String(updated._id),
  });

  await recordAuditLog({
    adminId: admin._id,
    action: "settlement.pay",
    entityType: "settlement",
    entityId: String(updated._id),
    previousValue: previousSnapshot,
    updatedValue: {
      status: "paid",
      referenceId: cleanRef,
      paymentMethod: updated.paymentMethod,
      amount: updated.amount,
    },
    req,
  });

  return updated;
};

export const rejectSettlementRecord = async ({
  settlementId,
  reason,
  admin,
  req,
}) => {
  const settlement = await Settlement.findById(settlementId);
  if (!settlement) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Settlement record not found.");
  }
  if (settlement.status === "paid") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Completed paid settlement records cannot be modified."
    );
  }
  if (settlement.status === "failed") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Settlement is already marked failed."
    );
  }

  const previousStatus = settlement.status;
  settlement.status = "failed";
  if (reason && String(reason).trim()) {
    settlement.notes = String(reason).trim();
  }
  await settlement.save();

  await recordAuditLog({
    adminId: admin._id,
    action: "settlement.reject",
    entityType: "settlement",
    entityId: String(settlement._id),
    previousValue: { status: previousStatus },
    updatedValue: { status: "failed", reason: settlement.notes },
    req,
  });

  return settlement;
};

export const buildAdminFinanceCsvReport = async ({
  period = "30d",
  from,
  to,
  cityId,
  vendorId,
} = {}) => {
  const finance = await getAdminFinanceSummary({
    period,
    from,
    to,
    cityId,
    vendorId,
  });
  const settlementsData = await listSettlements({
    page: 1,
    limit: 100,
    cityId,
    vendorId,
    from,
    to,
  });

  const escapeCsv = (val) => {
    const s = String(val ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = [
    ["Cartify Vendor-Wise Financial Report", new Date().toISOString()],
    [],
    ["Summary Metric", "Amount"],
    ["Vendor Weekly Earnings", finance.summary.totalVendorWeeklyEarnings],
    ["Vendor Monthly Earnings", finance.summary.totalVendorMonthlyEarnings],
    ["Total Gross Sales", finance.summary.totalGrossSales],
    ["Marketplace Commission", finance.summary.marketplaceCommission],
    ["Vendor Net Earnings", finance.summary.vendorEarnings],
    ["Completed Settlements", finance.summary.completedSettlements],
    ["Unsettled Vendor Balance", finance.summary.unsettledVendorBalance],
    [],
    [
      "Vendor",
      "City",
      "Commission",
      "Weekly Earnings",
      "Monthly Earnings",
      "Gross Sales",
      "Marketplace Commission",
      "Net Earnings",
      "Paid Settlements",
      "Available Balance",
    ],
    ...finance.vendorBalances.map((v) => [
      v.businessName,
      v.cityName,
      v.commissionType === "fixed"
        ? `Fixed ${v.commissionValue}`
        : `${v.commissionValue}%`,
      v.weeklyEarnings,
      v.monthlyEarnings,
      v.grossSales,
      v.marketplaceCommission,
      v.netEarnings,
      v.paidSettlement,
      v.availableForSettlement,
    ]),
    [],
    [
      "Settlement #",
      "Vendor",
      "City",
      "Amount",
      "Status",
      "Method",
      "Reference ID",
      "Date",
    ],
    ...settlementsData.items.map((s) => [
      s.settlementNumber,
      s.vendorName,
      s.cityName,
      s.amount,
      s.status,
      s.paymentMethod,
      s.referenceId,
      s.settlementDate ? new Date(s.settlementDate).toISOString().slice(0, 10) : "",
    ]),
  ];

  const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\n");
  const dateTag = new Date().toISOString().slice(0, 10);
  return {
    filename: `cartify-vendor-finance-${dateTag}.csv`,
    generatedAt: new Date().toISOString(),
    csv,
    summary: finance.summary,
  };
};
