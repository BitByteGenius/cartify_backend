import City from "../models/city.model.js";
import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import Settlement from "../models/settlement.model.js";
import AuthSession from "../models/authSession.model.js";
import User from "../models/user.model.js";
import { isEmailConfigured } from "../config/env.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { sendEmail } from "../services/email.service.js";
import { recordAuditLog } from "../services/audit.service.js";
import { getAdminVendorDashboardData } from "../services/adminVendor.service.js";
import { revokeAllUserSessions } from "../services/tokenSession.service.js";

const getScopedCityIdsForAdmin = (adminUser) => {
  const adminRole = adminUser?.adminProfile?.adminRole || "super_admin";
  if (adminRole === "super_admin") return null;
  const assigned = Array.isArray(adminUser?.adminProfile?.assignedCityIds)
    ? adminUser.adminProfile.assignedCityIds.map(String)
    : [];
  return assigned.length > 0 ? assigned : null;
};

const assertVendorCityAccess = (adminUser, cityId) => {
  const scoped = getScopedCityIdsForAdmin(adminUser);
  if (scoped && cityId && !scoped.includes(String(cityId))) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      "You do not have access to vendors in this city."
    );
  }
};

const normalizeVendorPermissions = (raw = {}, current = {}) => {
  const discountMgmt =
    raw.discountManagement !== undefined
      ? Boolean(raw.discountManagement)
      : current.discountManagement ?? true;
  return {
    productManagement:
      raw.productManagement !== undefined
        ? Boolean(raw.productManagement)
        : current.productManagement ?? true,
    inventoryManagement:
      raw.inventoryManagement !== undefined
        ? Boolean(raw.inventoryManagement)
        : current.inventoryManagement ?? true,
    orderManagement:
      raw.orderManagement !== undefined
        ? Boolean(raw.orderManagement)
        : current.orderManagement ?? true,
    discountManagement: discountMgmt,
    analytics:
      raw.analytics !== undefined
        ? Boolean(raw.analytics)
        : current.analytics ?? true,
    earnings:
      raw.earnings !== undefined
        ? Boolean(raw.earnings)
        : current.earnings ?? true,
  };
};

// GET /api/admin/vendors
export const getAdminVendors = asyncHandler(async (req, res) => {
  const filter = { role: "vendor" };
  const scopedIds = getScopedCityIdsForAdmin(req.user);

  if (req.query.cityId && String(req.query.cityId).trim()) {
    assertVendorCityAccess(req.user, req.query.cityId);
    filter.assignedCity = String(req.query.cityId).trim();
  } else if (scopedIds) {
    filter.assignedCity = { $in: scopedIds };
  }

  const status = String(req.query.status || "all").toLowerCase();
  if (status === "active") {
    filter.isActive = true;
    filter.isBlocked = { $ne: true };
    filter["vendorProfile.accountStatus"] = "active";
  } else if (status === "inactive") {
    filter.isActive = false;
  } else if (status === "suspended") {
    filter["vendorProfile.accountStatus"] = "suspended";
  } else if (status === "pending") {
    filter["vendorProfile.accountStatus"] = "pending";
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
      { "vendorProfile.businessName": regex },
    ];
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const [vendors, total] = await Promise.all([
    User.find(filter)
      .populate("assignedCity", "name state country code isActive")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  const vendorIds = vendors.map((v) => v._id);
  const [orderStats, productStats] = await Promise.all([
    Order.aggregate([
      { $match: { vendorId: { $in: vendorIds } } },
      {
        $group: {
          _id: "$vendorId",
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
      { $match: { vendorId: { $in: vendorIds } } },
      { $group: { _id: "$vendorId", totalProducts: { $sum: 1 } } },
    ]),
  ]);

  const orderMap = new Map(orderStats.map((s) => [String(s._id), s]));
  const productMap = new Map(productStats.map((s) => [String(s._id), s]));

  const formatted = vendors.map((v) => {
    const safe = v.toSafeJSON();
    const vid = String(v._id);
    const oStat = orderMap.get(vid);
    const pStat = productMap.get(vid);
    return {
      ...safe,
      createdAt: v.createdAt,
      totalOrders: oStat?.totalOrders || 0,
      totalRevenue: Math.round((oStat?.totalRevenue || 0) * 100) / 100,
      totalProducts: pStat?.totalProducts || 0,
    };
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendors fetched successfully.",
    data: formatted,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

// GET /api/admin/vendors/:id
export const getAdminVendorById = asyncHandler(async (req, res) => {
  const vendor = await User.findOne({ _id: req.params.id, role: "vendor" }).populate(
    "assignedCity",
    "name state country code isActive"
  );

  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  assertVendorCityAccess(req.user, vendor.assignedCity?._id || vendor.assignedCity);

  const data = await getAdminVendorDashboardData(vendor);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor dashboard fetched successfully.",
    data,
  });
});

// POST /api/admin/vendors
export const createAdminVendor = asyncHandler(async (req, res) => {
  const {
    firstName,
    lastName,
    businessName,
    email,
    phoneNumber = "",
    password,
    businessAddress = "",
    assignedCity = null,
    documents = [],
    bankDetails = null,
    accountStatus = "active",
    commissionRate,
    commissionType = "percentage",
    commissionValue,
    canFeatureProducts = true,
    permissions = {},
    sendInviteEmail = false,
  } = req.body;

  const cleanEmail = String(email).trim().toLowerCase();
  const existingEmail = await User.findOne({ email: cleanEmail });
  if (existingEmail) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      `A user with email '${cleanEmail}' already exists.`
    );
  }

  let cityDoc = null;
  if (assignedCity) {
    assertVendorCityAccess(req.user, assignedCity);
    cityDoc = await City.findById(assignedCity);
    if (!cityDoc) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Assigned city not found.");
    }
    if (cityDoc.vendorId) {
      cityDoc.vendorId = null;
      await cityDoc.save();
    }
  }

  const baseUsername = cleanEmail.split("@")[0].replace(/[^a-z0-9_]/g, "") || "vendor";
  const username = `${baseUsername}_${String(Date.now()).slice(-4)}`;
  const normalizedPerms = normalizeVendorPermissions(permissions);

  const resolvedCommType = commissionType === "fixed" ? "fixed" : "percentage";
  const resolvedCommValue = Number(commissionValue ?? commissionRate);
  if (!Number.isFinite(resolvedCommValue) || resolvedCommValue < 0) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Super Admin must specify a valid vendor commission."
    );
  }
  const resolvedCommRate =
    resolvedCommType === "percentage" ? resolvedCommValue : 0;

  const vendor = await User.create({
    firstName: String(firstName).trim(),
    lastName: String(lastName).trim(),
    username,
    email: cleanEmail,
    password: String(password),
    phoneNumber: String(phoneNumber).trim(),
    role: "vendor",
    isActive: true,
    isBlocked: false,
    isEmailVerified: true,
    assignedCity: cityDoc ? cityDoc._id : null,
    vendorProfile: {
      businessName: String(businessName).trim(),
      businessAddress: String(businessAddress).trim(),
      accountStatus,
      commissionRate: resolvedCommRate,
      commissionType: resolvedCommType,
      commissionValue: resolvedCommValue,
      useCustomCommission: true,
      canFeatureProducts: Boolean(canFeatureProducts),
      canManageDiscounts: normalizedPerms.discountManagement,
      permissions: normalizedPerms,
      documents: Array.isArray(documents)
        ? documents
            .filter((d) => d && (d.name || d.url))
            .map((d) => ({
              name: String(d.name || "Document").trim(),
              url: String(d.url || "").trim(),
            }))
        : [],
      bankDetails: bankDetails
        ? {
            accountHolderName: String(bankDetails.accountHolderName || "").trim(),
            accountNumber: String(bankDetails.accountNumber || "").trim(),
            ifscCode: String(bankDetails.ifscCode || "").trim(),
            bankName: String(bankDetails.bankName || "").trim(),
            upiId: String(bankDetails.upiId || "").trim(),
          }
        : null,
    },
  });

  await vendor.populate("assignedCity", "name state country code isActive");

  if (sendInviteEmail && isEmailConfigured()) {
    await sendEmail({
      to: vendor.email,
      subject: "Your OjiKart Vendor Account Credentials",
      html: `
        <h2>Welcome to OjiKart Marketplace</h2>
        <p>Your vendor account for <strong>${vendor.vendorProfile.businessName}</strong> has been created.</p>
        <p>Email: <strong>${vendor.email}</strong></p>
        <p>Temporary Password: <strong>${password}</strong></p>
        ${cityDoc ? `<p>Assigned City: <strong>${cityDoc.name}</strong></p>` : ""}
        <p>Please sign in via the OjiKart Vendor App and update your password.</p>
      `,
    }).catch((err) => {
      console.error("Vendor invite email failed:", err.message);
    });
  }

  await recordAuditLog({
    req,
    action: "VENDOR_CREATED",
    entityType: "vendor",
    entityId: vendor._id,
    updatedValue: {
      email: vendor.email,
      businessName: vendor.vendorProfile.businessName,
      assignedCity: cityDoc ? String(cityDoc._id) : null,
    },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Vendor created successfully.",
    data: vendor.toSafeJSON(),
  });
});

// PUT /api/admin/vendors/:id
export const updateAdminVendor = asyncHandler(async (req, res) => {
  const vendor = await User.findOne({ _id: req.params.id, role: "vendor" });
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  assertVendorCityAccess(req.user, vendor.assignedCity);
  const previous = vendor.toSafeJSON();

  const {
    firstName,
    lastName,
    businessName,
    email,
    phoneNumber,
    businessAddress,
    assignedCity,
    documents,
    bankDetails,
    accountStatus,
    commissionRate,
    commissionType,
    commissionValue,
    canFeatureProducts,
    permissions,
    isActive,
    isBlocked,
  } = req.body;

  if (email !== undefined) {
    const cleanEmail = String(email).trim().toLowerCase();
    if (cleanEmail !== vendor.email) {
      const taken = await User.findOne({ email: cleanEmail, _id: { $ne: vendor._id } });
      if (taken) {
        throw new ApiError(HTTP_STATUS.CONFLICT, "Email is already in use.");
      }
      vendor.email = cleanEmail;
    }
  }

  if (firstName !== undefined) vendor.firstName = String(firstName).trim();
  if (lastName !== undefined) vendor.lastName = String(lastName).trim();
  if (phoneNumber !== undefined) vendor.phoneNumber = String(phoneNumber).trim();
  if (isActive !== undefined) vendor.isActive = Boolean(isActive);
  if (isBlocked !== undefined) vendor.isBlocked = Boolean(isBlocked);

  if (assignedCity !== undefined) {
    if (!assignedCity) {
      vendor.assignedCity = null;
    } else {
      assertVendorCityAccess(req.user, assignedCity);
      const cityDoc = await City.findById(assignedCity);
      if (!cityDoc) {
        throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Assigned city not found.");
      }
      if (cityDoc.vendorId) {
        cityDoc.vendorId = null;
        await cityDoc.save();
      }
      vendor.assignedCity = cityDoc._id;
    }
  }

  if (!vendor.vendorProfile) vendor.vendorProfile = {};
  if (businessName !== undefined) {
    vendor.vendorProfile.businessName = String(businessName).trim();
  }
  if (businessAddress !== undefined) {
    vendor.vendorProfile.businessAddress = String(businessAddress).trim();
  }
  if (accountStatus !== undefined) {
    vendor.vendorProfile.accountStatus = accountStatus;
  }
  if (commissionRate !== undefined) {
    vendor.vendorProfile.commissionRate = Number(commissionRate);
    vendor.vendorProfile.useCustomCommission = true;
  }
  if (commissionType !== undefined) {
    vendor.vendorProfile.commissionType = commissionType;
    vendor.vendorProfile.useCustomCommission = true;
  }
  if (commissionValue !== undefined) {
    vendor.vendorProfile.commissionValue = Number(commissionValue);
    vendor.vendorProfile.useCustomCommission = true;
  }
  if (canFeatureProducts !== undefined) {
    vendor.vendorProfile.canFeatureProducts = Boolean(canFeatureProducts);
  }
  if (permissions && typeof permissions === "object") {
    const nextPerms = normalizeVendorPermissions(
      permissions,
      vendor.vendorProfile.permissions || {}
    );
    vendor.vendorProfile.permissions = nextPerms;
    vendor.vendorProfile.canManageDiscounts = nextPerms.discountManagement;
  }
  if (Array.isArray(documents)) {
    vendor.vendorProfile.documents = documents
      .filter((d) => d && (d.name || d.url))
      .map((d) => ({
        name: String(d.name || "Document").trim(),
        url: String(d.url || "").trim(),
      }));
  }
  if (bankDetails !== undefined) {
    vendor.vendorProfile.bankDetails = bankDetails
      ? {
          accountHolderName: String(bankDetails.accountHolderName || "").trim(),
          accountNumber: String(bankDetails.accountNumber || "").trim(),
          ifscCode: String(bankDetails.ifscCode || "").trim(),
          bankName: String(bankDetails.bankName || "").trim(),
          upiId: String(bankDetails.upiId || "").trim(),
        }
      : null;
  }

  await vendor.save();
  await vendor.populate("assignedCity", "name state country code isActive");

  await recordAuditLog({
    req,
    action: "VENDOR_UPDATED",
    entityType: "vendor",
    entityId: vendor._id,
    previousValue: previous,
    updatedValue: vendor.toSafeJSON(),
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor updated successfully.",
    data: vendor.toSafeJSON(),
  });
});

// PATCH /api/admin/vendors/:id/status
export const updateAdminVendorStatus = asyncHandler(async (req, res) => {
  const vendor = await User.findOne({ _id: req.params.id, role: "vendor" }).populate(
    "assignedCity",
    "name state country code isActive"
  );
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  assertVendorCityAccess(req.user, vendor.assignedCity?._id || vendor.assignedCity);

  const previous = {
    isActive: vendor.isActive,
    isBlocked: vendor.isBlocked,
    accountStatus: vendor.vendorProfile?.accountStatus || "active",
  };

  if (!vendor.vendorProfile) vendor.vendorProfile = {};
  if (req.body.accountStatus !== undefined) {
    vendor.vendorProfile.accountStatus = req.body.accountStatus;
  }
  if (req.body.isActive !== undefined) {
    vendor.isActive = Boolean(req.body.isActive);
  }
  if (req.body.isBlocked !== undefined) {
    vendor.isBlocked = Boolean(req.body.isBlocked);
  }

  await vendor.save();

  if (
    vendor.isBlocked ||
    !vendor.isActive ||
    vendor.vendorProfile.accountStatus === "suspended"
  ) {
    await revokeAllUserSessions(vendor._id, {
      reason: "Vendor status suspended or disabled by Admin",
      bumpTokenVersion: true,
    });
  }

  const updated = {
    isActive: vendor.isActive,
    isBlocked: vendor.isBlocked,
    accountStatus: vendor.vendorProfile.accountStatus,
  };

  await recordAuditLog({
    req,
    action: "VENDOR_STATUS_UPDATED",
    entityType: "vendor",
    entityId: vendor._id,
    previousValue: previous,
    updatedValue: updated,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor status updated successfully.",
    data: vendor.toSafeJSON(),
  });
});

// PATCH /api/admin/vendors/:id/permissions
export const updateAdminVendorPermissions = asyncHandler(async (req, res) => {
  const vendor = await User.findOne({ _id: req.params.id, role: "vendor" }).populate(
    "assignedCity",
    "name state country code isActive"
  );
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  assertVendorCityAccess(req.user, vendor.assignedCity?._id || vendor.assignedCity);

  if (!vendor.vendorProfile) vendor.vendorProfile = {};
  const previous = {
    permissions: vendor.vendorProfile.permissions || {},
    canFeatureProducts: vendor.vendorProfile.canFeatureProducts,
  };

  const nextPerms = normalizeVendorPermissions(
    req.body,
    vendor.vendorProfile.permissions || {}
  );
  vendor.vendorProfile.permissions = nextPerms;
  vendor.vendorProfile.canManageDiscounts = nextPerms.discountManagement;
  if (req.body.canFeatureProducts !== undefined) {
    vendor.vendorProfile.canFeatureProducts = Boolean(req.body.canFeatureProducts);
  }

  await vendor.save();

  await recordAuditLog({
    req,
    action: "VENDOR_PERMISSIONS_UPDATED",
    entityType: "vendor",
    entityId: vendor._id,
    previousValue: previous,
    updatedValue: {
      permissions: nextPerms,
      canFeatureProducts: vendor.vendorProfile.canFeatureProducts,
    },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor permissions updated successfully.",
    data: vendor.toSafeJSON(),
  });
});

// PATCH /api/admin/vendors/:id/city
export const changeAdminVendorCity = asyncHandler(async (req, res) => {
  const vendor = await User.findOne({ _id: req.params.id, role: "vendor" });
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  assertVendorCityAccess(req.user, vendor.assignedCity);
  const previousCity = vendor.assignedCity ? String(vendor.assignedCity) : null;

  const { cityId, syncProductsCity = true } = req.body;
  let cityDoc = null;
  if (cityId) {
    assertVendorCityAccess(req.user, cityId);
    cityDoc = await City.findById(cityId);
    if (!cityDoc) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Target city not found.");
    }
    if (cityDoc.vendorId) {
      cityDoc.vendorId = null;
      await cityDoc.save();
    }
    vendor.assignedCity = cityDoc._id;
    if (syncProductsCity) {
      await Product.updateMany(
        { vendorId: vendor._id },
        { $set: { cityId: cityDoc._id } }
      );
    }
  } else {
    vendor.assignedCity = null;
  }

  await vendor.save();
  await vendor.populate("assignedCity", "name state country code isActive");

  await recordAuditLog({
    req,
    action: "VENDOR_CITY_CHANGED",
    entityType: "vendor",
    entityId: vendor._id,
    previousValue: { assignedCity: previousCity },
    updatedValue: { assignedCity: cityDoc ? String(cityDoc._id) : null },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: cityDoc
      ? `Vendor assigned to ${cityDoc.name}.`
      : "Vendor unassigned from city.",
    data: vendor.toSafeJSON(),
  });
});

// PATCH /api/admin/vendors/:id/reset-password
export const resetAdminVendorPassword = asyncHandler(async (req, res) => {
  const vendor = await User.findOne({ _id: req.params.id, role: "vendor" }).select(
    "+password"
  );
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  assertVendorCityAccess(req.user, vendor.assignedCity);

  vendor.password = String(req.body.password);
  vendor.failedLoginAttempts = 0;
  vendor.lockUntil = null;
  vendor.tokenVersion = Number(vendor.tokenVersion || 0) + 1;
  await vendor.save();

  await revokeAllUserSessions(vendor._id, {
    reason: "Vendor password reset by Admin",
    bumpTokenVersion: false,
  });

  await recordAuditLog({
    req,
    action: "VENDOR_PASSWORD_RESET",
    entityType: "vendor",
    entityId: vendor._id,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor password reset and active sessions revoked.",
  });
});

// DELETE /api/admin/vendors/:id
export const deleteAdminVendor = asyncHandler(async (req, res) => {
  const vendor = await User.findOne({ _id: req.params.id, role: "vendor" });
  if (!vendor) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  assertVendorCityAccess(req.user, vendor.assignedCity);

  const [orderCount, productCount, settlementCount] = await Promise.all([
    Order.countDocuments({ vendorId: vendor._id }),
    Product.countDocuments({ vendorId: vendor._id }),
    Settlement.countDocuments({ vendorId: vendor._id }),
  ]);

  if (orderCount > 0 || productCount > 0 || settlementCount > 0) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      "Cannot delete a vendor with existing orders, products, or settlements. Suspend or deactivate the account instead."
    );
  }

  await AuthSession.deleteMany({ userId: vendor._id });
  await User.findByIdAndDelete(vendor._id);

  await recordAuditLog({
    req,
    action: "VENDOR_DELETED",
    entityType: "vendor",
    entityId: vendor._id,
    previousValue: {
      email: vendor.email,
      businessName: vendor.vendorProfile?.businessName || "",
    },
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor deleted successfully.",
  });
});
