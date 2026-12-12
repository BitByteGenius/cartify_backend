import mongoose from "mongoose";
import AuditLog from "../models/auditLog.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";

// GET /api/admin/audit-logs
export const listAdminAuditLogs = asyncHandler(async (req, res) => {
  const safePage = Math.max(Number(req.query.page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);

  const filter = {};
  if (req.query.entityType && req.query.entityType !== "all") {
    filter.entityType = String(req.query.entityType).trim();
  }
  if (req.query.adminId && mongoose.isValidObjectId(req.query.adminId)) {
    filter.adminId = req.query.adminId;
  }
  if (req.query.action && String(req.query.action).trim()) {
    filter.action = new RegExp(String(req.query.action).trim(), "i");
  }
  if (req.query.from || req.query.to) {
    filter.createdAt = {};
    if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.createdAt.$lte = new Date(req.query.to);
  }
  if (req.query.search && String(req.query.search).trim()) {
    const rx = new RegExp(String(req.query.search).trim(), "i");
    filter.$or = [
      { action: rx },
      { entityType: rx },
      { entityId: rx },
      { adminEmail: rx },
      { ipAddress: rx },
    ];
  }

  const [total, items, entityTypes] = await Promise.all([
    AuditLog.countDocuments(filter),
    AuditLog.find(filter)
      .populate("adminId", "firstName lastName email adminProfile")
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    AuditLog.distinct("entityType"),
  ]);

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Audit logs fetched successfully.",
    data: {
      items: items.map((log) => ({
        id: String(log._id),
        adminId: log.adminId?._id ? String(log.adminId._id) : String(log.adminId || ""),
        adminName: log.adminId
          ? `${log.adminId.firstName || ""} ${log.adminId.lastName || ""}`.trim() ||
            log.adminEmail
          : log.adminEmail || "System",
        adminEmail: log.adminId?.email || log.adminEmail || "",
        adminRole: log.adminRole || log.adminId?.adminProfile?.adminRole || "",
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId || "",
        previousValue: log.previousValue ?? null,
        updatedValue: log.updatedValue ?? null,
        ipAddress: log.ipAddress || "",
        userAgent: log.userAgent || "",
        createdAt: log.createdAt,
      })),
      entityTypes: entityTypes.filter(Boolean).sort(),
    },
    pagination: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(Math.ceil(total / safeLimit), 1),
    },
  });
});
