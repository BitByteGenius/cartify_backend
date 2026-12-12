import AuditLog from "../models/auditLog.model.js";

export const extractClientMeta = (req) => {
  const forwarded = req?.headers?.["x-forwarded-for"];
  const ipAddress =
    (typeof forwarded === "string" && forwarded.split(",")[0]?.trim()) ||
    req?.ip ||
    req?.socket?.remoteAddress ||
    "";
  const userAgent = String(req?.headers?.["user-agent"] || "");
  return { ipAddress, userAgent };
};

export const recordAuditLog = async ({
  req = null,
  admin = null,
  action,
  entityType,
  entityId = "",
  previousValue = null,
  updatedValue = null,
}) => {
  try {
    const actor = admin || req?.user || null;
    const { ipAddress, userAgent } = extractClientMeta(req);

    await AuditLog.create({
      adminId: actor?._id || actor?.id || null,
      adminEmail: actor?.email || "",
      adminRole: actor?.adminProfile?.adminRole || actor?.role || "",
      action,
      entityType,
      entityId: entityId ? String(entityId) : "",
      previousValue,
      updatedValue,
      ipAddress,
      userAgent,
    });
  } catch (err) {
    // Audit logging must not crash a primary successful operation if storage lags.
    console.error("Failed to record audit log:", err.message);
  }
};
