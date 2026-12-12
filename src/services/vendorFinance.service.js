import Order from "../models/order.model.js";
import Settlement from "../models/settlement.model.js";

const EXCLUDED_FROM_SALES = new Set(["cancelled", "returned"]);

const roundCurrency = (val) => Math.round((Number(val) || 0) * 100) / 100;

export const resolvePeriodStart = (period, now = new Date()) => {
  const p = String(period || "all").toLowerCase();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p === "7d") {
    const d = new Date(todayStart);
    d.setDate(d.getDate() - 6);
    return d;
  }
  if (p === "30d") {
    const d = new Date(todayStart);
    d.setDate(d.getDate() - 29);
    return d;
  }
  if (p === "this_month") {
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return null;
};

export const computeVendorFinanceSummary = ({
  orders = [],
  settlements = [],
  commissionRate = 10,
  otherChargeRate = 0,
}) => {
  let totalSalesCount = 0;
  let totalSales = 0;
  let grossRevenue = 0;
  let marketplaceCommission = 0;
  let otherCharges = 0;
  let refunds = 0;
  let netEarnings = 0;
  let pendingSettlementFromOrders = 0;
  let availableBalance = 0;

  const transactions = [];

  for (const order of orders) {
    const id = String(order.id || order._id || "");
    const shortOrderId =
      id.length > 8 ? `#${id.slice(-8).toUpperCase()}` : `#${id}`;
    const status = String(order.status || "processing").toLowerCase();
    const paymentStatus = String(order.paymentStatus || "pending").toLowerCase();
    const amount = Number(order.totalAmount || 0);
    const txDate = order.orderDate || order.createdAt || new Date();

    if (EXCLUDED_FROM_SALES.has(status)) {
      if (paymentStatus === "refunded" || paymentStatus === "paid") {
        refunds += amount;
        transactions.push({
          id: `tx-ref-${id}`,
          orderId: id,
          shortOrderId,
          transactionDate: txDate,
          type: "refund",
          amount: roundCurrency(amount),
          commissionAmount: 0,
          netAmount: roundCurrency(-amount),
          status: "refunded",
          paymentMethod: order.paymentMethod || "",
        });
      }
      continue;
    }

    totalSalesCount += 1;
    totalSales += amount;
    grossRevenue += amount;

    const commission =
      order.commissionAmount !== undefined &&
      order.commissionAmount !== null &&
      Number(order.commissionAmount) > 0
        ? Number(order.commissionAmount)
        : (amount * Number(commissionRate)) / 100;

    const extraCharge = (amount * Number(otherChargeRate)) / 100;

    const net =
      order.netAmount !== undefined && order.netAmount !== null
        ? Number(order.netAmount) - extraCharge
        : amount - commission - extraCharge;

    marketplaceCommission += commission;
    otherCharges += extraCharge;
    netEarnings += net;

    if (status === "delivered") {
      if (order.settlementStatus !== "settled") {
        availableBalance += net;
      }
    } else {
      pendingSettlementFromOrders += net;
    }

    transactions.push({
      id: `tx-ord-${id}`,
      orderId: id,
      shortOrderId,
      transactionDate: txDate,
      type: "order_credit",
      amount: roundCurrency(amount),
      commissionAmount: roundCurrency(commission),
      netAmount: roundCurrency(net),
      status: status === "delivered" ? "completed" : "pending",
      paymentMethod: order.paymentMethod || "",
    });
  }

  let paidSettlement = 0;
  let processingSettlement = 0;

  const formattedSettlements = settlements.map((s) => {
    const id = String(s.id || s._id || "");
    const amount = Number(s.amount || 0);
    const status = String(s.status || "paid").toLowerCase();
    if (status === "paid") {
      paidSettlement += amount;
    } else if (
      status === "pending" ||
      status === "approved" ||
      status === "processing"
    ) {
      processingSettlement += amount;
    }

    return {
      id,
      settlementNumber:
        s.settlementNumber ||
        `SET-${id.slice(-6).toUpperCase()}`,
      settlementDate: s.settlementDate || s.createdAt,
      amount: roundCurrency(amount),
      status,
      paymentMethod: s.paymentMethod || "Bank Transfer",
      referenceId: s.referenceId || "",
      notes: s.notes || "",
    };
  });

  const adjustedAvailable = Math.max(availableBalance - processingSettlement, 0);
  const pendingSettlement = pendingSettlementFromOrders + processingSettlement;

  transactions.sort(
    (a, b) => new Date(b.transactionDate) - new Date(a.transactionDate)
  );
  formattedSettlements.sort(
    (a, b) => new Date(b.settlementDate) - new Date(a.settlementDate)
  );

  return {
    summary: {
      totalSalesCount,
      totalSales: roundCurrency(totalSales),
      grossRevenue: roundCurrency(grossRevenue),
      commissionRate: Number(commissionRate) || 0,
      marketplaceCommission: roundCurrency(marketplaceCommission),
      otherCharges: roundCurrency(otherCharges),
      refunds: roundCurrency(refunds),
      netEarnings: roundCurrency(netEarnings),
      pendingSettlement: roundCurrency(pendingSettlement),
      paidSettlement: roundCurrency(paidSettlement),
      availableBalance: roundCurrency(adjustedAvailable),
    },
    transactions,
    settlements: formattedSettlements,
  };
};

export const buildEarningsCsvReport = ({
  summary,
  transactions = [],
  vendor,
}) => {
  const escapeCsv = (val) => {
    const s = String(val ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines = [
    ["Cartify Vendor Earnings Report"],
    ["Business", vendor.vendorProfile?.businessName || vendor.email],
    ["City", vendor.assignedCity?.name || ""],
    ["Generated At", new Date().toISOString()],
    [],
    ["Summary Metric", "Amount"],
    ["Total Sales Orders", summary.totalSalesCount],
    ["Gross Revenue", summary.grossRevenue],
    ["Marketplace Commission", summary.marketplaceCommission],
    ["Other Charges", summary.otherCharges],
    ["Refunds", summary.refunds],
    ["Net Earnings", summary.netEarnings],
    ["Pending Settlement", summary.pendingSettlement],
    ["Paid Settlement", summary.paidSettlement],
    ["Available Balance", summary.availableBalance],
    [],
    [
      "Order ID",
      "Transaction Date",
      "Type",
      "Gross Amount",
      "Commission",
      "Net Amount",
      "Status",
      "Payment Method",
    ],
    ...transactions.map((tx) => [
      tx.shortOrderId,
      new Date(tx.transactionDate).toISOString(),
      tx.type,
      tx.amount,
      tx.commissionAmount,
      tx.netAmount,
      tx.status,
      tx.paymentMethod,
    ]),
  ];

  return lines.map((row) => row.map(escapeCsv).join(",")).join("\n");
};

export const getVendorFinanceData = async ({
  vendor,
  cityId,
  period = "all",
  from,
  to,
}) => {
  const orderScope = { vendorId: vendor._id, cityId };
  const settlementScope = { vendorId: vendor._id, cityId };

  const startDate = from ? new Date(from) : resolvePeriodStart(period);
  const endDate = to ? new Date(to) : null;

  if (startDate || endDate) {
    orderScope.orderDate = {};
    if (startDate && !Number.isNaN(startDate.getTime())) {
      orderScope.orderDate.$gte = startDate;
    }
    if (endDate && !Number.isNaN(endDate.getTime())) {
      orderScope.orderDate.$lte = endDate;
    }
    if (Object.keys(orderScope.orderDate).length === 0) {
      delete orderScope.orderDate;
    }
  }

  const [orders, settlements] = await Promise.all([
    Order.find(orderScope)
      .select(
        "status totalAmount commissionAmount netAmount paymentMethod paymentStatus settlementStatus orderDate createdAt"
      )
      .sort({ orderDate: -1 })
      .lean(),
    Settlement.find(settlementScope).sort({ settlementDate: -1 }).lean(),
  ]);

  const commissionRate = vendor.vendorProfile?.commissionRate ?? 10;
  return computeVendorFinanceSummary({
    orders,
    settlements,
    commissionRate,
  });
};
