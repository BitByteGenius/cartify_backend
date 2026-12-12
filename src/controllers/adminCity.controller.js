import City from "../models/city.model.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import User from "../models/user.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { recordAuditLog } from "../services/audit.service.js";
import { getAdminCityDashboardData } from "../services/adminCity.service.js";

const parsePinCodes = (raw) => {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(raw.map((s) => String(s).trim()).filter(Boolean))
    );
  }
  if (typeof raw === "string") {
    return Array.from(
      new Set(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
  }
  return [];
};

const getScopedCityIdsForAdmin = (adminUser) => {
  const adminRole = adminUser?.adminProfile?.adminRole || "super_admin";
  if (adminRole === "super_admin") return null;
  const assigned = Array.isArray(adminUser?.adminProfile?.assignedCityIds)
    ? adminUser.adminProfile.assignedCityIds.map(String)
    : [];
  return assigned.length > 0 ? assigned : null;
};

const assertCityAccess = (adminUser, cityId) => {
  const scoped = getScopedCityIdsForAdmin(adminUser);
  if (scoped && !scoped.includes(String(cityId))) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "You do not have access to this city."
    );
  }
};

// GET /api/cities (public Customer App endpoint)
export const getPublicCities = asyncHandler(async (req, res) => {
  const now = new Date();
  const filter = {
    isActive: true,
    $or: [{ launchDate: null }, { launchDate: { $lte: now } }],
  };

  if (req.query.pinCode) {
    filter.pinCodes = String(req.query.pinCode).trim();
  }

  const cities = await City.find(filter)
    .select("name state country code pinCodes launchDate description isActive")
    .sort({ name: 1 });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Available cities fetched successfully.",
    data: cities,
  });
});

// GET /api/admin/cities/vendor-options
export const getCityVendorOptions = asyncHandler(async (_req, res) => {
  const vendors = await User.find({ role: "vendor" })
    .select("firstName lastName email phoneNumber assignedCity isActive vendorProfile")
    .populate("assignedCity", "name code")
    .sort({ firstName: 1, lastName: 1 })
    .lean();

  const formatted = vendors.map((v) => ({
    id: String(v._id),
    firstName: v.firstName,
    lastName: v.lastName,
    fullName: `${v.firstName || ""} ${v.lastName || ""}`.trim(),
    businessName: v.vendorProfile?.businessName || "",
    email: v.email,
    phoneNumber: v.phoneNumber || "",
    isActive: v.isActive !== false,
    accountStatus: v.vendorProfile?.accountStatus || "active",
    assignedCityId: v.assignedCity?._id ? String(v.assignedCity._id) : null,
    assignedCityName: v.assignedCity?.name || null,
  }));

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor options fetched successfully.",
    data: formatted,
  });
});

// GET /api/admin/cities
export const getAdminCities = asyncHandler(async (req, res) => {
  const filter = {};
  const scopedIds = getScopedCityIdsForAdmin(req.user);
  if (scopedIds) {
    filter._id = { $in: scopedIds };
  }

  if (req.query.status === "active") {
    filter.isActive = true;
  } else if (req.query.status === "inactive") {
    filter.isActive = false;
  }

  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "i");
    filter.$or = [
      { name: regex },
      { state: regex },
      { code: regex },
      { pinCodes: regex },
    ];
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const [cities, total] = await Promise.all([
    City.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    City.countDocuments(filter),
  ]);

  const cityIds = cities.map((c) => c._id);
  const [vendors, orderStats, productStats] = await Promise.all([
    User.find({ role: "vendor", assignedCity: { $in: cityIds } })
      .select("firstName lastName email assignedCity vendorProfile isActive")
      .lean(),
    Order.aggregate([
      { $match: { cityId: { $in: cityIds } } },
      {
        $group: {
          _id: "$cityId",
          totalOrders: { $sum: 1 },
          totalRevenue: {
            $sum: {
              $cond: [
                { $in: ["$status", ["cancelled", "returned"]] },
                0,
                "$totalAmount",
              ],
            },
          },
        },
      },
    ]),
    Product.aggregate([
      { $match: { cityId: { $in: cityIds } } },
      { $group: { _id: "$cityId", totalProducts: { $sum: 1 } } },
    ]),
  ]);

  const vendorsByCity = new Map();
  for (const v of vendors) {
    const cid = String(v.assignedCity);
    if (!vendorsByCity.has(cid)) vendorsByCity.set(cid, []);
    vendorsByCity.get(cid).push({
      id: String(v._id),
      name: `${v.firstName || ""} ${v.lastName || ""}`.trim(),
      businessName: v.vendorProfile?.businessName || "",
      email: v.email,
      accountStatus: v.vendorProfile?.accountStatus || "active",
      isActive: v.isActive !== false,
    });
  }

  const orderMap = new Map(orderStats.map((s) => [String(s._id), s]));
  const productMap = new Map(productStats.map((s) => [String(s._id), s]));

  const enriched = cities.map((c) => {
    const cid = String(c._id);
    const cityVendors = vendorsByCity.get(cid) || [];
    const oStat = orderMap.get(cid);
    const pStat = productMap.get(cid);
    return {
      ...c,
      id: cid,
      vendorId: null,
      vendorCount: cityVendors.length,
      vendors: cityVendors,
      totalOrders: oStat?.totalOrders || 0,
      totalRevenue: Math.round((oStat?.totalRevenue || 0) * 100) / 100,
      totalProducts: pStat?.totalProducts || 0,
    };
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Cities fetched successfully.",
    data: enriched,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// GET /api/admin/cities/:id
export const getAdminCityById = asyncHandler(async (req, res) => {
  assertCityAccess(req.user, req.params.id);

  const city = await City.findById(req.params.id);
  if (!city) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "City not found.");
  }

  const data = await getAdminCityDashboardData(city);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "City dashboard fetched successfully.",
    data,
  });
});

const applyCityVendorAssignments = async ({ cityId, vendorIds }) => {
  const uniqueIds = Array.from(new Set(vendorIds.map(String)));

  if (uniqueIds.length > 0) {
    const existingVendors = await User.find({
      _id: { $in: uniqueIds },
      role: "vendor",
    }).select("_id");

    if (existingVendors.length !== uniqueIds.length) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "One or more selected vendor IDs are invalid."
      );
    }

    await User.updateMany(
      { _id: { $in: uniqueIds }, role: "vendor" },
      { $set: { assignedCity: cityId } }
    );
  }

  // Unassign vendors that were previously on this city but removed from vendorIds
  await User.updateMany(
    {
      role: "vendor",
      assignedCity: cityId,
      ...(uniqueIds.length > 0 ? { _id: { $nin: uniqueIds } } : {}),
    },
    { $set: { assignedCity: null } }
  );
};

// POST /api/admin/cities
export const createAdminCity = asyncHandler(async (req, res) => {
  const {
    name,
    state = "",
    country = "India",
    code = "",
    pinCodes = [],
    isActive = true,
    launchDate,
    description = "",
    commissionOverride = null,
    vendorIds = [],
    newVendor = null,
  } = req.body;

  const duplicate = await City.findOne({
    name: new RegExp(`^${String(name).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
  });
  if (duplicate) {
    throw new ApiError(HTTP_STATUS.CONFLICT, `City '${name}' already exists.`);
  }

  const city = await City.create({
    name: String(name).trim(),
    state: String(state).trim(),
    country: String(country).trim() || "India",
    code: String(code).trim().toUpperCase(),
    pinCodes: parsePinCodes(pinCodes),
    isActive: Boolean(isActive),
    launchDate: launchDate ? new Date(launchDate) : new Date(),
    description: String(description).trim(),
    commissionOverride: commissionOverride || null,
    vendorId: null, // Multi-vendor per city uses User.assignedCity
  });

  const assignedIds = [...(Array.isArray(vendorIds) ? vendorIds.map(String) : [])];

  if (newVendor && typeof newVendor === "object") {
    const email = String(newVendor.email).trim().toLowerCase();
    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      await City.findByIdAndDelete(city._id);
      throw new ApiError(
        HTTP_STATUS.CONFLICT,
        `A user with email '${email}' already exists.`
      );
    }

    const baseUsername =
      String(newVendor.username || email.split("@")[0])
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, "") || "vendor";
    const username = `${baseUsername}_${String(Date.now()).slice(-4)}`;

    const nvCommType =
      newVendor.commissionType === "fixed" ? "fixed" : "percentage";
    const nvCommValue = Number(
      newVendor.commissionValue ?? newVendor.commissionRate
    );
    if (!Number.isFinite(nvCommValue) || nvCommValue < 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Super Admin must specify a valid commission for the new vendor."
      );
    }

    const createdVendor = await User.create({
      firstName: String(newVendor.firstName).trim(),
      lastName: String(newVendor.lastName).trim(),
      username,
      email,
      password: String(newVendor.password),
      phoneNumber: String(newVendor.phoneNumber || "").trim(),
      role: "vendor",
      isActive: true,
      isEmailVerified: true,
      assignedCity: city._id,
      vendorProfile: {
        businessName: String(newVendor.businessName).trim(),
        businessAddress: String(newVendor.businessAddress || "").trim(),
        accountStatus: "active",
        commissionType: nvCommType,
        commissionValue: nvCommValue,
        commissionRate: nvCommType === "percentage" ? nvCommValue : 0,
        useCustomCommission: true,
      },
    });

    assignedIds.push(String(createdVendor._id));

    await recordAuditLog({
      req,
      action: "VENDOR_CREATED",
      entityType: "vendor",
      entityId: createdVendor._id,
      updatedValue: {
        email: createdVendor.email,
        assignedCity: String(city._id),
      },
    });
  }

  if (assignedIds.length > 0) {
    await applyCityVendorAssignments({
      cityId: city._id,
      vendorIds: assignedIds,
    });
  }

  await recordAuditLog({
    req,
    action: "CITY_CREATED",
    entityType: "city",
    entityId: city._id,
    updatedValue: {
      name: city.name,
      code: city.code,
      vendorIds: assignedIds,
    },
  });

  const dashboardData = await getAdminCityDashboardData(city);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "City created successfully.",
    data: dashboardData,
  });
});

// PUT /api/admin/cities/:id
export const updateAdminCity = asyncHandler(async (req, res) => {
  assertCityAccess(req.user, req.params.id);

  const city = await City.findById(req.params.id);
  if (!city) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "City not found.");
  }

  const previous = city.toJSON();
  const {
    name,
    state,
    country,
    code,
    pinCodes,
    isActive,
    launchDate,
    description,
    commissionOverride,
    vendorIds,
  } = req.body;

  if (name !== undefined) city.name = String(name).trim();
  if (state !== undefined) city.state = String(state).trim();
  if (country !== undefined) city.country = String(country).trim();
  if (code !== undefined) city.code = String(code).trim().toUpperCase();
  if (pinCodes !== undefined) city.pinCodes = parsePinCodes(pinCodes);
  if (isActive !== undefined) city.isActive = Boolean(isActive);
  if (launchDate !== undefined) {
    city.launchDate = launchDate ? new Date(launchDate) : null;
  }
  if (description !== undefined) city.description = String(description).trim();
  if (commissionOverride !== undefined) {
    city.commissionOverride = commissionOverride;
  }
  city.vendorId = null; // Ensure multi-vendor compatibility

  await city.save();

  if (Array.isArray(vendorIds)) {
    await applyCityVendorAssignments({
      cityId: city._id,
      vendorIds,
    });
  }

  await recordAuditLog({
    req,
    action: "CITY_UPDATED",
    entityType: "city",
    entityId: city._id,
    previousValue: previous,
    updatedValue: { ...city.toJSON(), vendorIds },
  });

  const dashboardData = await getAdminCityDashboardData(city);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "City updated successfully.",
    data: dashboardData,
  });
});

// PATCH /api/admin/cities/:id/status
export const toggleAdminCityStatus = asyncHandler(async (req, res) => {
  assertCityAccess(req.user, req.params.id);

  const city = await City.findById(req.params.id);
  if (!city) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "City not found.");
  }

  const previousActive = city.isActive;
  city.isActive = Boolean(req.body.isActive);
  await city.save();

  await recordAuditLog({
    req,
    action: "CITY_STATUS_UPDATED",
    entityType: "city",
    entityId: city._id,
    previousValue: { isActive: previousActive },
    updatedValue: { isActive: city.isActive },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: city.isActive
      ? "City activated successfully."
      : "City deactivated successfully.",
    data: city,
  });
});

// PUT /api/admin/cities/:id/vendors
export const assignCityVendors = asyncHandler(async (req, res) => {
  assertCityAccess(req.user, req.params.id);

  const city = await City.findById(req.params.id);
  if (!city) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "City not found.");
  }

  const previousVendors = await User.find({
    role: "vendor",
    assignedCity: city._id,
  })
    .select("_id")
    .lean();

  const vendorIds = req.body.vendorIds || [];
  await applyCityVendorAssignments({ cityId: city._id, vendorIds });

  if (city.vendorId) {
    city.vendorId = null;
    await city.save();
  }

  await recordAuditLog({
    req,
    action: "CITY_VENDORS_ASSIGNED",
    entityType: "city",
    entityId: city._id,
    previousValue: { vendorIds: previousVendors.map((v) => String(v._id)) },
    updatedValue: { vendorIds },
  });

  const dashboardData = await getAdminCityDashboardData(city);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "City vendors updated successfully.",
    data: dashboardData,
  });
});

// DELETE /api/admin/cities/:id
export const deleteAdminCity = asyncHandler(async (req, res) => {
  assertCityAccess(req.user, req.params.id);

  const city = await City.findById(req.params.id);
  if (!city) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "City not found.");
  }

  const [orderCount, productCount] = await Promise.all([
    Order.countDocuments({ cityId: city._id }),
    Product.countDocuments({ cityId: city._id }),
  ]);

  if (orderCount > 0 || productCount > 0) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Cannot delete a city that has existing orders or products. Deactivate it instead."
    );
  }

  await User.updateMany(
    { role: "vendor", assignedCity: city._id },
    { $set: { assignedCity: null } }
  );

  await City.findByIdAndDelete(city._id);

  await recordAuditLog({
    req,
    action: "CITY_DELETED",
    entityType: "city",
    entityId: city._id,
    previousValue: city.toJSON(),
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "City deleted successfully.",
  });
});
