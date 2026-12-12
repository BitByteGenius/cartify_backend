import { getOrCreateMarketplaceSettings } from "../models/marketplaceSettings.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { recordAuditLog } from "../services/audit.service.js";

export const validateSettingsPayload = (body = {}) => {
  const errors = [];

  if (
    body.marketplaceName !== undefined &&
    !String(body.marketplaceName).trim()
  ) {
    errors.push("Marketplace name cannot be empty.");
  }
  if (body.contactEmail !== undefined && String(body.contactEmail).trim()) {
    const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRx.test(String(body.contactEmail).trim())) {
      errors.push("Valid contact email is required.");
    }
  }
  if (body.taxRate !== undefined) {
    const n = Number(body.taxRate);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      errors.push("taxRate must be between 0 and 100.");
    }
  }
  for (const field of ["deliveryCharge", "freeDeliveryThreshold", "minOrderAmount"]) {
    if (body[field] !== undefined) {
      const n = Number(body[field]);
      if (!Number.isFinite(n) || n < 0) {
        errors.push(`${field} must be a non-negative number.`);
      }
    }
  }
  if (body.globalCommission?.commissionValue !== undefined) {
    const n = Number(body.globalCommission.commissionValue);
    const type =
      body.globalCommission.commissionType === "fixed" ? "fixed" : "percentage";
    if (!Number.isFinite(n) || n < 0 || (type === "percentage" && n > 100)) {
      errors.push("globalCommission.commissionValue is invalid.");
    }
  }

  return errors;
};

// Public GET /api/settings/public
export const getPublicSettings = asyncHandler(async (_req, res) => {
  const s = await getOrCreateMarketplaceSettings();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Marketplace public settings fetched successfully.",
    data: {
      marketplaceName: s.marketplaceName,
      logoUrl: s.logoUrl,
      contactEmail: s.contactEmail,
      supportPhone: s.supportPhone,
      currency: s.currency,
      currencySymbol: s.currencySymbol,
      taxRate: s.taxRate,
      deliveryCharge: s.deliveryCharge,
      freeDeliveryThreshold: s.freeDeliveryThreshold,
      minOrderAmount: s.minOrderAmount,
      paymentMethods: {
        razorpayEnabled: Boolean(s.paymentGateway?.razorpayEnabled),
        codEnabled: Boolean(s.paymentGateway?.codEnabled),
        upiEnabled: Boolean(s.paymentGateway?.upiEnabled),
      },
      maintenanceMode: s.maintenanceMode,
      appVersion: s.appVersion,
    },
  });
});

// Admin GET /api/admin/settings
export const getAdminSettings = asyncHandler(async (_req, res) => {
  const settings = await getOrCreateMarketplaceSettings();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin settings fetched successfully.",
    data: settings,
  });
});

// Admin PUT /api/admin/settings
export const updateAdminSettings = asyncHandler(async (req, res) => {
  const errors = validateSettingsPayload(req.body);
  if (errors.length > 0) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, errors.join(", "));
  }

  const settings = await getOrCreateMarketplaceSettings();
  const previousValue = {
    marketplaceName: settings.marketplaceName,
    currency: settings.currency,
    taxRate: settings.taxRate,
    deliveryCharge: settings.deliveryCharge,
    minOrderAmount: settings.minOrderAmount,
    maintenanceMode: settings.maintenanceMode?.enabled,
  };

  const b = req.body || {};
  if (b.marketplaceName !== undefined) {
    settings.marketplaceName = String(b.marketplaceName).trim();
  }
  if (b.logoUrl !== undefined) settings.logoUrl = String(b.logoUrl).trim();
  if (b.contactEmail !== undefined) {
    settings.contactEmail = String(b.contactEmail).trim();
  }
  if (b.supportPhone !== undefined) {
    settings.supportPhone = String(b.supportPhone).trim();
  }
  if (b.currency !== undefined) {
    settings.currency = String(b.currency).trim().toUpperCase();
  }
  if (b.currencySymbol !== undefined) {
    settings.currencySymbol = String(b.currencySymbol).trim();
  }
  if (b.taxRate !== undefined) settings.taxRate = Number(b.taxRate);
  if (b.deliveryCharge !== undefined) {
    settings.deliveryCharge = Number(b.deliveryCharge);
  }
  if (b.freeDeliveryThreshold !== undefined) {
    settings.freeDeliveryThreshold = Number(b.freeDeliveryThreshold);
  }
  if (b.minOrderAmount !== undefined) {
    settings.minOrderAmount = Number(b.minOrderAmount);
  }

  if (b.paymentGateway && typeof b.paymentGateway === "object") {
    settings.paymentGateway = {
      razorpayEnabled: Boolean(b.paymentGateway.razorpayEnabled),
      codEnabled: Boolean(b.paymentGateway.codEnabled),
      upiEnabled: Boolean(b.paymentGateway.upiEnabled),
      mode: b.paymentGateway.mode === "live" ? "live" : "sandbox",
    };
  }

  if (b.globalCommission && typeof b.globalCommission === "object") {
    settings.globalCommission = {
      commissionType:
        b.globalCommission.commissionType === "fixed" ? "fixed" : "percentage",
      commissionValue: Number(b.globalCommission.commissionValue ?? 0),
    };
  }

  if (b.notificationConfig && typeof b.notificationConfig === "object") {
    settings.notificationConfig = {
      fcmEnabled: Boolean(b.notificationConfig.fcmEnabled),
      emailAlerts: Boolean(b.notificationConfig.emailAlerts),
      smsAlerts: Boolean(b.notificationConfig.smsAlerts),
    };
  }

  if (b.maintenanceMode && typeof b.maintenanceMode === "object") {
    settings.maintenanceMode = {
      enabled: Boolean(b.maintenanceMode.enabled),
      message: String(b.maintenanceMode.message || "").trim(),
    };
  }

  if (b.appVersion && typeof b.appVersion === "object") {
    settings.appVersion = {
      customerMinVersion: String(
        b.appVersion.customerMinVersion || "1.0.0"
      ).trim(),
      vendorMinVersion: String(b.appVersion.vendorMinVersion || "1.0.0").trim(),
      forceUpdate: Boolean(b.appVersion.forceUpdate),
    };
  }

  settings.updatedBy = req.user._id;
  await settings.save();

  await recordAuditLog({
    adminId: req.user._id,
    action: "MARKETPLACE_SETTINGS_UPDATED",
    entityType: "settings",
    entityId: String(settings._id),
    previousValue,
    updatedValue: {
      marketplaceName: settings.marketplaceName,
      currency: settings.currency,
      taxRate: settings.taxRate,
      deliveryCharge: settings.deliveryCharge,
      minOrderAmount: settings.minOrderAmount,
      maintenanceMode: settings.maintenanceMode?.enabled,
    },
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Marketplace settings updated successfully.",
    data: settings,
  });
});
