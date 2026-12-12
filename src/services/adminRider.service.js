import mongoose from "mongoose";
import City from "../models/city.model.js";
import Order from "../models/order.model.js";
import User from "../models/user.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import { recordAuditLog } from "./audit.service.js";

const ACTIVE_DELIVERY_STATUSES = new Set([
  "accepted",
  "processing",
  "ready_for_dispatch",
  "shipped",
  "out_for_delivery",
]);

export const computeRiderDeliveryStats = (orders = []) => {
  let totalAssigned = 0;
  let completedDeliveries = 0;
  let activeDeliveries = 0;
  let cancelledDeliveries = 0;
  let totalMinutes = 0;
  let timedCount = 0;

  for (const order of orders) {
    totalAssigned += 1;
    const status = String(order.status || "").toLowerCase();
    if (status === "delivered") {
      completedDeliveries += 1;
      if (order.deliveryAssignedAt && (order.deliveredAt || order.updatedAt)) {
        const diffMs =
          new Date(order.deliveredAt || order.updatedAt) -
          new Date(order.deliveryAssignedAt);
        if (diffMs > 0) {
          totalMinutes += diffMs / 60000;
          timedCount += 1;
        }
      }
    } else if (status === "cancelled" || status === "returned") {
      cancelledDeliveries += 1;
    } else if (ACTIVE_DELIVERY_STATUSES.has(status)) {
      activeDeliveries += 1;
    }
  }

  const completionRate =
    totalAssigned > 0
      ? Math.round((completedDeliveries / totalAssigned) * 1000) / 10
      : 0;
  const avgDeliveryMinutes =
    timedCount > 0 ? Math.round((totalMinutes / timedCount) * 10) / 10 : 0;

  return {
    totalAssigned,
    completedDeliveries,
    activeDeliveries,
    cancelledDeliveries,
    completionRate,
    avgDeliveryMinutes,
  };
};

export const listRiders = async ({
  page = 1,
  limit = 20,
  search = "",
  cityId,
  status,
} = {}) => {
  const safePage = Math.max(Number(page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const filter = { role: "rider" };
  if (cityId && mongoose.isValidObjectId(cityId)) {
    filter.assignedCity = cityId;
  }
  if (status && status !== "all") {
    const s = String(status).toLowerCase();
    if (s === "active") filter.isActive = true;
    else if (s === "inactive") filter.isActive = false;
    else filter["riderProfile.availabilityStatus"] = s;
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(String(search).trim(), "i");
    filter.$or = [
      { firstName: rx },
      { lastName: rx },
      { email: rx },
      { phoneNumber: rx },
      { "riderProfile.vehicleNumber": rx },
    ];
  }

  const [total, riders] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select("-password")
      .populate("assignedCity", "name code isActive")
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
  ]);

  const riderIds = riders.map((r) => r._id);
  const orders = riderIds.length
    ? await Order.find({ riderId: { $in: riderIds } })
        .select("riderId status deliveryAssignedAt deliveredAt updatedAt")
        .lean()
    : [];

  const ordersByRider = new Map();
  for (const o of orders) {
    const k = String(o.riderId);
    if (!ordersByRider.has(k)) ordersByRider.set(k, []);
    ordersByRider.get(k).push(o);
  }

  const items = riders.map((r) => {
    const stats = computeRiderDeliveryStats(ordersByRider.get(String(r._id)) || []);
    return {
      id: String(r._id),
      firstName: r.firstName,
      lastName: r.lastName,
      fullName: `${r.firstName || ""} ${r.lastName || ""}`.trim() || r.email,
      email: r.email,
      phoneNumber: r.phoneNumber || "",
      isActive: Boolean(r.isActive),
      cityId: r.assignedCity?._id ? String(r.assignedCity._id) : null,
      cityName: r.assignedCity?.name || "Unassigned",
      cityCode: r.assignedCity?.code || "",
      vehicleType: r.riderProfile?.vehicleType || "bike",
      vehicleNumber: r.riderProfile?.vehicleNumber || "",
      licenseNumber: r.riderProfile?.licenseNumber || "",
      availabilityStatus: r.riderProfile?.availabilityStatus || "offline",
      rating: Number(r.riderProfile?.rating ?? 5),
      notes: r.riderProfile?.notes || "",
      stats,
      createdAt: r.createdAt,
    };
  });

  return {
    items,
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    },
  };
};

export const createRiderAccount = async ({ body, admin, req }) => {
  const {
    firstName,
    lastName,
    email,
    phoneNumber = "",
    password,
    assignedCity,
    vehicleType = "bike",
    vehicleNumber = "",
    licenseNumber = "",
    notes = "",
  } = body;

  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!firstName || !lastName || !cleanEmail || !password || String(password).length < 6) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "First name, last name, valid email, and 6+ char password are required."
    );
  }

  const existing = await User.findOne({ email: cleanEmail });
  if (existing) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      `A user with email '${cleanEmail}' already exists.`
    );
  }

  let cityDoc = null;
  if (assignedCity) {
    if (!mongoose.isValidObjectId(assignedCity)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Invalid assignedCity ID.");
    }
    cityDoc = await City.findById(assignedCity);
    if (!cityDoc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, "Assigned city not found.");
    }
  }

  const baseUsername =
    cleanEmail.split("@")[0].replace(/[^a-z0-9_]/g, "") || "rider";
  const username = `${baseUsername}_r_${String(Date.now()).slice(-4)}`;

  const rider = await User.create({
    firstName: String(firstName).trim(),
    lastName: String(lastName).trim(),
    username,
    email: cleanEmail,
    password: String(password),
    phoneNumber: String(phoneNumber).trim(),
    role: "rider",
    isActive: true,
    isEmailVerified: true,
    assignedCity: cityDoc ? cityDoc._id : null,
    riderProfile: {
      vehicleType,
      vehicleNumber: String(vehicleNumber).trim(),
      licenseNumber: String(licenseNumber).trim(),
      availabilityStatus: "available",
      isVerified: true,
      notes: String(notes).trim(),
    },
  });

  await recordAuditLog({
    adminId: admin._id,
    action: "RIDER_CREATED",
    entityType: "rider",
    entityId: String(rider._id),
    updatedValue: {
      email: rider.email,
      assignedCity: cityDoc ? String(cityDoc._id) : null,
      vehicleType,
    },
    req,
  });

  return rider.toSafeJSON();
};

export const updateRiderProfile = async ({ riderId, body, admin, req }) => {
  const rider = await User.findOne({ _id: riderId, role: "rider" });
  if (!rider) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Rider not found.");
  }

  if (!rider.riderProfile) rider.riderProfile = {};
  const previousValue = {
    firstName: rider.firstName,
    lastName: rider.lastName,
    assignedCity: rider.assignedCity ? String(rider.assignedCity) : null,
    vehicleType: rider.riderProfile.vehicleType,
    vehicleNumber: rider.riderProfile.vehicleNumber,
    availabilityStatus: rider.riderProfile.availabilityStatus,
  };

  if (body.firstName !== undefined) rider.firstName = String(body.firstName).trim();
  if (body.lastName !== undefined) rider.lastName = String(body.lastName).trim();
  if (body.phoneNumber !== undefined) rider.phoneNumber = String(body.phoneNumber).trim();

  if (body.assignedCity !== undefined) {
    if (body.assignedCity === null || body.assignedCity === "") {
      rider.assignedCity = null;
    } else {
      const city = await City.findById(body.assignedCity);
      if (!city) throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Assigned city not found.");
      rider.assignedCity = city._id;
    }
  }

  if (body.vehicleType !== undefined) rider.riderProfile.vehicleType = body.vehicleType;
  if (body.vehicleNumber !== undefined) {
    rider.riderProfile.vehicleNumber = String(body.vehicleNumber).trim();
  }
  if (body.licenseNumber !== undefined) {
    rider.riderProfile.licenseNumber = String(body.licenseNumber).trim();
  }
  if (body.availabilityStatus !== undefined) {
    rider.riderProfile.availabilityStatus = body.availabilityStatus;
  }
  if (body.notes !== undefined) rider.riderProfile.notes = String(body.notes).trim();

  await rider.save();

  await recordAuditLog({
    adminId: admin._id,
    action: "RIDER_UPDATED",
    entityType: "rider",
    entityId: String(rider._id),
    previousValue,
    updatedValue: {
      assignedCity: rider.assignedCity ? String(rider.assignedCity) : null,
      vehicleType: rider.riderProfile.vehicleType,
      vehicleNumber: rider.riderProfile.vehicleNumber,
      availabilityStatus: rider.riderProfile.availabilityStatus,
    },
    req,
  });

  return rider.toSafeJSON();
};

export const toggleRiderStatus = async ({ riderId, isActive, admin, req }) => {
  const rider = await User.findOne({ _id: riderId, role: "rider" });
  if (!rider) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Rider not found.");
  }

  const prev = rider.isActive;
  rider.isActive = Boolean(isActive);
  if (!rider.riderProfile) rider.riderProfile = {};
  if (!rider.isActive) {
    rider.riderProfile.availabilityStatus = "suspended";
  } else if (rider.riderProfile.availabilityStatus === "suspended") {
    rider.riderProfile.availabilityStatus = "available";
  }
  await rider.save();

  await recordAuditLog({
    adminId: admin._id,
    action: "RIDER_STATUS_CHANGED",
    entityType: "rider",
    entityId: String(rider._id),
    previousValue: { isActive: prev },
    updatedValue: { isActive: rider.isActive },
    req,
  });

  return rider.toSafeJSON();
};

export const getRiderDetailAndHistory = async ({ riderId }) => {
  const rider = await User.findOne({ _id: riderId, role: "rider" })
    .select("-password")
    .populate("assignedCity", "name code state")
    .lean();
  if (!rider) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Rider not found.");
  }

  const orders = await Order.find({ riderId: rider._id })
    .populate("userId", "firstName lastName phoneNumber")
    .populate("vendorId", "vendorProfile")
    .populate("cityId", "name code")
    .sort({ deliveryAssignedAt: -1, createdAt: -1 })
    .limit(50)
    .lean();

  const stats = computeRiderDeliveryStats(orders);

  return {
    rider: {
      id: String(rider._id),
      fullName: `${rider.firstName || ""} ${rider.lastName || ""}`.trim() || rider.email,
      firstName: rider.firstName,
      lastName: rider.lastName,
      email: rider.email,
      phoneNumber: rider.phoneNumber || "",
      isActive: Boolean(rider.isActive),
      cityId: rider.assignedCity?._id ? String(rider.assignedCity._id) : null,
      cityName: rider.assignedCity?.name || "Unassigned",
      vehicleType: rider.riderProfile?.vehicleType || "bike",
      vehicleNumber: rider.riderProfile?.vehicleNumber || "",
      licenseNumber: rider.riderProfile?.licenseNumber || "",
      availabilityStatus: rider.riderProfile?.availabilityStatus || "offline",
      rating: Number(rider.riderProfile?.rating ?? 5),
    },
    stats,
    deliveries: orders.map((o) => ({
      orderId: String(o._id),
      shortOrderId: `#${String(o._id).slice(-8).toUpperCase()}`,
      status: o.status,
      totalAmount: Number(o.totalAmount || 0),
      customerName: o.userId
        ? `${o.userId.firstName || ""} ${o.userId.lastName || ""}`.trim()
        : "Customer",
      vendorName: o.vendorId?.vendorProfile?.businessName || "Vendor",
      cityName: o.cityId?.name || "City",
      deliveryAssignedAt: o.deliveryAssignedAt || null,
      deliveredAt: o.deliveredAt || null,
      orderDate: o.orderDate || o.createdAt,
    })),
  };
};

export const listDeliveryAssignments = async ({
  cityId,
  riderId,
  status,
  page = 1,
  limit = 20,
} = {}) => {
  const safePage = Math.max(Number(page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);

  const filter = {};
  if (cityId && mongoose.isValidObjectId(cityId)) filter.cityId = cityId;
  if (riderId && mongoose.isValidObjectId(riderId)) filter.riderId = riderId;
  if (status === "unassigned") {
    filter.riderId = null;
    filter.status = {
      $in: ["accepted", "processing", "ready_for_dispatch", "shipped"],
    };
  } else if (status === "assigned") {
    filter.riderId = { $ne: null };
  } else if (status && status !== "all") {
    filter.status = status;
  } else {
    filter.$or = [
      { riderId: { $ne: null } },
      { status: { $in: ["accepted", "ready_for_dispatch", "shipped", "out_for_delivery"] } },
    ];
  }

  const [total, orders] = await Promise.all([
    Order.countDocuments(filter),
    Order.find(filter)
      .populate("riderId", "firstName lastName phoneNumber riderProfile")
      .populate("vendorId", "vendorProfile")
      .populate("userId", "firstName lastName phoneNumber")
      .populate("cityId", "name code")
      .sort({ updatedAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
  ]);

  return {
    items: orders.map((o) => ({
      orderId: String(o._id),
      shortOrderId: `#${String(o._id).slice(-8).toUpperCase()}`,
      status: o.status,
      totalAmount: Number(o.totalAmount || 0),
      cityId: o.cityId?._id ? String(o.cityId._id) : null,
      cityName: o.cityId?.name || "Unassigned",
      vendorName: o.vendorId?.vendorProfile?.businessName || "Vendor",
      customerName: o.userId
        ? `${o.userId.firstName || ""} ${o.userId.lastName || ""}`.trim()
        : "Customer",
      riderId: o.riderId?._id ? String(o.riderId._id) : null,
      riderName: o.riderId
        ? `${o.riderId.firstName || ""} ${o.riderId.lastName || ""}`.trim()
        : null,
      riderVehicle: o.riderId?.riderProfile?.vehicleNumber || "",
      deliveryAssignedAt: o.deliveryAssignedAt || null,
      deliveredAt: o.deliveredAt || null,
      orderDate: o.orderDate || o.createdAt,
    })),
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    },
  };
};

export const assignRiderToDelivery = async ({
  orderId,
  riderId,
  note = "",
  admin,
  req,
}) => {
  const [order, rider] = await Promise.all([
    Order.findById(orderId),
    User.findOne({ _id: riderId, role: "rider" }),
  ]);

  if (!order) throw new ApiError(HTTP_STATUS.NOT_FOUND, "Order not found.");
  if (!rider) throw new ApiError(HTTP_STATUS.NOT_FOUND, "Rider not found.");
  if (!rider.isActive) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Cannot assign an inactive rider.");
  }
  if (
    order.cityId &&
    rider.assignedCity &&
    String(order.cityId) !== String(rider.assignedCity)
  ) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Rider must be assigned to the same city as the delivery order."
    );
  }

  const prevRider = order.riderId ? String(order.riderId) : null;
  order.riderId = rider._id;
  order.deliveryAssignedAt = new Date();
  if (note) order.deliveryNote = String(note).trim();
  order.timeline.push({
    status: order.status,
    note: `Rider ${rider.firstName} ${rider.lastName} assigned by admin`,
    timestamp: new Date(),
    actorRole: "admin",
  });
  await order.save();

  await recordAuditLog({
    adminId: admin._id,
    action: "DELIVERY_RIDER_ASSIGNED",
    entityType: "order",
    entityId: String(order._id),
    previousValue: { riderId: prevRider },
    updatedValue: { riderId: String(rider._id) },
    req,
  });

  return order;
};
