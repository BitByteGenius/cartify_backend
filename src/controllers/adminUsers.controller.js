import mongoose from "mongoose";
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLES,
  ROLE_DEFAULT_PERMISSIONS,
  resolveEffectivePermissions,
} from "../constants/permissions.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import AuthSession from "../models/authSession.model.js";
import City from "../models/city.model.js";
import User from "../models/user.model.js";
import { recordAuditLog } from "../services/audit.service.js";
import { revokeAllUserSessions } from "../services/tokenSession.service.js";
import ApiError from "../utils/apiError.js";
import { sendSuccess } from "../utils/apiResponse.js";
import asyncHandler from "../utils/asyncHandler.js";

const sanitizePermissions = (permissions, adminRole) => {
  if (adminRole === "super_admin") return ["*"];
  if (!Array.isArray(permissions) || permissions.length === 0) {
    return [...(ROLE_DEFAULT_PERMISSIONS[adminRole] || ["view"])];
  }
  const allowed = new Set(ADMIN_PERMISSIONS);
  const filtered = [...new Set(permissions.map(String).filter((p) => allowed.has(p)))];
  return filtered.length > 0 ? filtered : ["view"];
};

export const validateAdminUserPayload = (body = {}, { isUpdate = false } = {}) => {
  const errors = [];
  if (!isUpdate || body.firstName !== undefined) {
    if (!String(body.firstName || "").trim()) errors.push("First name is required");
  }
  if (!isUpdate || body.lastName !== undefined) {
    if (!String(body.lastName || "").trim()) errors.push("Last name is required");
  }
  if (!isUpdate) {
    const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRx.test(String(body.email || "").trim())) {
      errors.push("Valid email is required");
    }
    if (!body.password || String(body.password).length < 6) {
      errors.push("Password must be at least 6 characters");
    }
  }
  if (body.adminRole !== undefined && !ADMIN_ROLES.includes(String(body.adminRole))) {
    errors.push(`adminRole must be one of: ${ADMIN_ROLES.join(", ")}`);
  }
  if (body.permissions !== undefined && !Array.isArray(body.permissions)) {
    errors.push("permissions must be an array");
  }
  if (body.assignedCityIds !== undefined) {
    if (!Array.isArray(body.assignedCityIds)) {
      errors.push("assignedCityIds must be an array");
    } else if (
      body.assignedCityIds.some((id) => !mongoose.isValidObjectId(String(id)))
    ) {
      errors.push("All assignedCityIds must be valid City IDs");
    }
  }
  return errors;
};

const formatAdminUser = (u) => ({
  id: String(u._id),
  firstName: u.firstName || "",
  lastName: u.lastName || "",
  fullName: `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email,
  email: u.email,
  phoneNumber: u.phoneNumber || "",
  isActive: Boolean(u.isActive),
  adminRole: u.adminProfile?.adminRole || "super_admin",
  permissions: u.adminProfile?.permissions || [],
  effectivePermissions: resolveEffectivePermissions(u),
  assignedCityIds: Array.isArray(u.adminProfile?.assignedCityIds)
    ? u.adminProfile.assignedCityIds.map((c) => String(c._id || c))
    : [],
  assignedCities: Array.isArray(u.adminProfile?.assignedCityIds)
    ? u.adminProfile.assignedCityIds
        .filter((c) => c && typeof c === "object" && c.name)
        .map((c) => ({ id: String(c._id), name: c.name, code: c.code || "" }))
    : [],
  twoFactorEnabled: Boolean(u.adminProfile?.twoFactorEnabled),
  lastLoginAt: u.adminProfile?.lastLoginAt || null,
  createdAt: u.createdAt,
});

// GET /api/admin/users
export const listAdminUsers = asyncHandler(async (req, res) => {
  const filter = { role: "admin" };
  if (req.query.adminRole && req.query.adminRole !== "all") {
    filter["adminProfile.adminRole"] = req.query.adminRole;
  }
  if (req.query.status === "active") filter.isActive = true;
  if (req.query.status === "inactive") filter.isActive = false;

  if (req.query.search && String(req.query.search).trim()) {
    const rx = new RegExp(String(req.query.search).trim(), "i");
    filter.$or = [{ firstName: rx }, { lastName: rx }, { email: rx }];
  }

  const users = await User.find(filter)
    .select("-password")
    .populate("adminProfile.assignedCityIds", "name code")
    .sort({ createdAt: -1 })
    .lean();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin users fetched successfully.",
    data: {
      items: users.map(formatAdminUser),
      roleDefaults: ROLE_DEFAULT_PERMISSIONS,
      availableRoles: ADMIN_ROLES,
      availablePermissions: ADMIN_PERMISSIONS,
    },
  });
});

// POST /api/admin/users
export const createAdminUser = asyncHandler(async (req, res) => {
  const errors = validateAdminUserPayload(req.body, { isUpdate: false });
  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, errors.join(", "));
  }

  const {
    firstName,
    lastName,
    email,
    phoneNumber = "",
    password,
    adminRole = "operations_manager",
    permissions = [],
    assignedCityIds = [],
    isActive = true,
  } = req.body;

  const cleanEmail = String(email).trim().toLowerCase();
  const exists = await User.findOne({ email: cleanEmail });
  if (exists) {
    throw new ApiError(
      HTTP_STATUS.CONFLICT,
      `A user with email '${cleanEmail}' already exists.`
    );
  }

  if (assignedCityIds.length > 0) {
    const foundCities = await City.countDocuments({
      _id: { $in: assignedCityIds },
    });
    if (foundCities !== assignedCityIds.length) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "One or more assignedCityIds were not found."
      );
    }
  }

  const baseUsername =
    cleanEmail.split("@")[0].replace(/[^a-z0-9_]/g, "") || "admin";
  const username = `${baseUsername}_adm_${String(Date.now()).slice(-4)}`;
  const effectivePerms = sanitizePermissions(permissions, adminRole);

  const created = await User.create({
    firstName: String(firstName).trim(),
    lastName: String(lastName).trim(),
    username,
    email: cleanEmail,
    password: String(password),
    phoneNumber: String(phoneNumber).trim(),
    role: "admin",
    isActive: Boolean(isActive),
    isEmailVerified: true,
    adminProfile: {
      adminRole,
      permissions: effectivePerms,
      assignedCityIds,
      twoFactorEnabled: false,
    },
  });

  await recordAuditLog({
    adminId: req.user._id,
    action: "ADMIN_USER_CREATED",
    entityType: "admin_user",
    entityId: String(created._id),
    updatedValue: {
      email: created.email,
      adminRole,
      permissions: effectivePerms,
      assignedCityIds,
    },
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Admin user created successfully.",
    data: formatAdminUser(created),
  });
});

// PUT /api/admin/users/:id
export const updateAdminUser = asyncHandler(async (req, res) => {
  const errors = validateAdminUserPayload(req.body, { isUpdate: true });
  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, errors.join(", "));
  }

  const target = await User.findOne({ _id: req.params.id, role: "admin" });
  if (!target) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Admin account not found.");
  }

  const isSelf = String(target._id) === String(req.user._id);
  const currentRole = target.adminProfile?.adminRole || "super_admin";
  const nextRole = req.body.adminRole || currentRole;

  if (isSelf && nextRole !== "super_admin") {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "You cannot demote your own Super Admin role."
    );
  }
  if (isSelf && req.body.isActive === false) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "You cannot deactivate your own account."
    );
  }

  if (currentRole === "super_admin" && (nextRole !== "super_admin" || req.body.isActive === false)) {
    const otherActiveSuperAdmins = await User.countDocuments({
      _id: { $ne: target._id },
      role: "admin",
      isActive: true,
      "adminProfile.adminRole": "super_admin",
    });
    if (otherActiveSuperAdmins === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Cannot remove or disable the last active Super Admin."
      );
    }
  }

  const previousValue = {
    adminRole: currentRole,
    permissions: target.adminProfile?.permissions || [],
    assignedCityIds: (target.adminProfile?.assignedCityIds || []).map(String),
    isActive: target.isActive,
  };

  if (req.body.firstName !== undefined) target.firstName = String(req.body.firstName).trim();
  if (req.body.lastName !== undefined) target.lastName = String(req.body.lastName).trim();
  if (req.body.phoneNumber !== undefined) target.phoneNumber = String(req.body.phoneNumber).trim();
  if (req.body.isActive !== undefined) target.isActive = Boolean(req.body.isActive);

  if (!target.adminProfile) target.adminProfile = {};
  if (req.body.adminRole !== undefined) target.adminProfile.adminRole = nextRole;
  if (req.body.permissions !== undefined || req.body.adminRole !== undefined) {
    target.adminProfile.permissions = sanitizePermissions(
      req.body.permissions ?? target.adminProfile.permissions,
      nextRole
    );
  }
  if (Array.isArray(req.body.assignedCityIds)) {
    target.adminProfile.assignedCityIds = req.body.assignedCityIds;
  }

  await target.save();

  if (!target.isActive) {
    await revokeAllUserSessions(target._id, {
      reason: "Admin account deactivated",
      bumpTokenVersion: true,
    });
  }

  await recordAuditLog({
    adminId: req.user._id,
    action: "ADMIN_PERMISSIONS_UPDATED",
    entityType: "admin_user",
    entityId: String(target._id),
    previousValue,
    updatedValue: {
      adminRole: target.adminProfile.adminRole,
      permissions: target.adminProfile.permissions,
      assignedCityIds: (target.adminProfile.assignedCityIds || []).map(String),
      isActive: target.isActive,
    },
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin account updated successfully.",
    data: formatAdminUser(target),
  });
});

// PATCH /api/admin/users/:id/status
export const toggleAdminUserStatus = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, role: "admin" });
  if (!target) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Admin account not found.");
  }

  const nextActive = Boolean(req.body.isActive);
  if (String(target._id) === String(req.user._id) && !nextActive) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "You cannot deactivate your own account."
    );
  }

  if (!nextActive && target.adminProfile?.adminRole === "super_admin") {
    const others = await User.countDocuments({
      _id: { $ne: target._id },
      role: "admin",
      isActive: true,
      "adminProfile.adminRole": "super_admin",
    });
    if (others === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Cannot deactivate the last active Super Admin."
      );
    }
  }

  const prev = target.isActive;
  target.isActive = nextActive;
  await target.save();

  if (!nextActive) {
    await revokeAllUserSessions(target._id, {
      reason: "Admin account deactivated",
      bumpTokenVersion: true,
    });
  }

  await recordAuditLog({
    adminId: req.user._id,
    action: "ADMIN_STATUS_CHANGED",
    entityType: "admin_user",
    entityId: String(target._id),
    previousValue: { isActive: prev },
    updatedValue: { isActive: nextActive },
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: `Admin account ${nextActive ? "activated" : "suspended"}.`,
    data: formatAdminUser(target),
  });
});

// DELETE /api/admin/users/:id
export const deleteAdminUser = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, role: "admin" });
  if (!target) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Admin account not found.");
  }

  if (String(target._id) === String(req.user._id)) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "You cannot delete your own admin account."
    );
  }

  if (target.adminProfile?.adminRole === "super_admin") {
    const others = await User.countDocuments({
      _id: { $ne: target._id },
      role: "admin",
      isActive: true,
      "adminProfile.adminRole": "super_admin",
    });
    if (others === 0) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        "Cannot delete the last active Super Admin."
      );
    }
  }

  await Promise.all([
    User.deleteOne({ _id: target._id }),
    AuthSession.deleteMany({ userId: target._id }),
  ]);

  await recordAuditLog({
    adminId: req.user._id,
    action: "ADMIN_USER_DELETED",
    entityType: "admin_user",
    entityId: String(target._id),
    previousValue: { email: target.email, adminRole: target.adminProfile?.adminRole },
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin account deleted successfully.",
  });
});
