const EXCLUDED_FROM_SPEND = new Set(["cancelled", "returned"]);
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export const computeCustomerMetrics = ({
  customer,
  orders = [],
  cities = [],
  supportHistory = [],
}) => {
  const cityById = new Map();
  const cityIdByName = new Map();
  for (const c of cities) {
    const cid = String(c._id || c.id);
    cityById.set(cid, c);
    if (c.name) cityIdByName.set(String(c.name).trim().toLowerCase(), cid);
  }

  let totalOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let totalSpending = 0;
  let validOrderCount = 0;
  let lastOrderAt = null;
  let latestOrderCityId = null;
  const citySpendMap = new Map();

  const sortedOrders = [...orders].sort(
    (a, b) =>
      new Date(b.orderDate || b.createdAt || 0) -
      new Date(a.orderDate || a.createdAt || 0)
  );

  for (const order of sortedOrders) {
    totalOrders += 1;
    const status = String(order.status || "processing").toLowerCase();
    const amount = Number(order.totalAmount || 0);
    const oDate = order.orderDate || order.createdAt || null;
    if (!lastOrderAt && oDate) lastOrderAt = oDate;

    const oCityId = order.cityId ? String(order.cityId) : null;
    if (!latestOrderCityId && oCityId) latestOrderCityId = oCityId;

    if (status === "delivered") completedOrders += 1;
    if (status === "cancelled") cancelledOrders += 1;

    if (!EXCLUDED_FROM_SPEND.has(status)) {
      totalSpending += amount;
      validOrderCount += 1;
    }

    const cKey = oCityId || "unassigned";
    const cName = oCityId ? cityById.get(oCityId)?.name || "Unknown City" : "Unassigned";
    const current = citySpendMap.get(cKey) || {
      cityId: oCityId,
      cityName: cName,
      orders: 0,
      spending: 0,
    };
    current.orders += 1;
    if (!EXCLUDED_FROM_SPEND.has(status)) {
      current.spending = round2(current.spending + amount);
    }
    citySpendMap.set(cKey, current);
  }

  // Resolve primary city: explicit selectedCityId -> latest order city -> matching address city
  let resolvedCityId = customer.selectedCityId
    ? String(customer.selectedCityId._id || customer.selectedCityId)
    : null;

  if (!resolvedCityId && latestOrderCityId) {
    resolvedCityId = latestOrderCityId;
  }

  if (!resolvedCityId && Array.isArray(customer.addresses)) {
    for (const addr of customer.addresses) {
      const addrCity = String(addr?.city || "").trim().toLowerCase();
      if (addrCity && cityIdByName.has(addrCity)) {
        resolvedCityId = cityIdByName.get(addrCity);
        break;
      }
    }
  }

  const resolvedCity = resolvedCityId ? cityById.get(resolvedCityId) : null;

  return {
    customer: {
      id: String(customer._id || customer.id),
      firstName: customer.firstName || "",
      lastName: customer.lastName || "",
      fullName: `${customer.firstName || ""} ${customer.lastName || ""}`.trim(),
      email: customer.email || "",
      phoneNumber: customer.phoneNumber || "",
      cityId: resolvedCityId,
      cityName: resolvedCity?.name || "Unassigned",
      isActive: customer.isActive !== false,
      isBlocked: Boolean(customer.isBlocked),
      isEmailVerified: Boolean(customer.isEmailVerified),
      createdAt: customer.createdAt || null,
      addressesCount: Array.isArray(customer.addresses)
        ? customer.addresses.length
        : 0,
    },
    stats: {
      totalOrders,
      completedOrders,
      cancelledOrders,
      totalSpending: round2(totalSpending),
      lifetimeValue: round2(totalSpending),
      averageOrderValue:
        validOrderCount > 0 ? round2(totalSpending / validOrderCount) : 0,
      lastOrderAt,
    },
    cityBreakdown: Array.from(citySpendMap.values()).sort(
      (a, b) => b.spending - a.spending || b.orders - a.orders
    ),
    recentOrders: sortedOrders.slice(0, 15).map((o) => ({
      id: String(o._id || o.id),
      orderDate: o.orderDate || o.createdAt,
      status: o.status || "processing",
      totalAmount: round2(o.totalAmount || 0),
      paymentMethod: o.paymentMethod || "",
      paymentStatus: o.paymentStatus || "pending",
      cityId: o.cityId ? String(o.cityId) : null,
      cityName: o.cityId ? cityById.get(String(o.cityId))?.name || "" : "",
    })),
    supportHistory,
  };
};
