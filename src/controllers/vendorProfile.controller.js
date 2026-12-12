import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Readable } from "stream";
import User from "../models/user.model.js";
import cloudinary from "../config/cloudinary.js";
import env, { isCloudinaryConfigured } from "../config/env.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { revokeAllUserSessions } from "../services/tokenSession.service.js";

const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const FORBIDDEN_VENDOR_FIELDS = [
  "assignedCity",
  "cityId",
  "role",
  "isActive",
  "accountStatus",
  "commissionRate",
  "canFeatureProducts",
  "canManageDiscounts",
];

export const assertNoRestrictedProfileFields = (body = {}) => {
  const attempted = FORBIDDEN_VENDOR_FIELDS.filter((field) => {
    if (body[field] !== undefined) return true;
    if (body.vendorProfile && body.vendorProfile[field] !== undefined) {
      return true;
    }
    return false;
  });

  if (attempted.length > 0) {
    throw new ApiError(
      HTTP_STATUS.FORBIDDEN,
      `Assigned city and sensitive business permissions (${attempted.join(", ")}) cannot be modified by vendor.`
    );
  }
};

// GET /api/vendor/profile
export const getVendorProfile = asyncHandler(async (req, res) => {
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor profile fetched successfully.",
    data: {
      user: req.vendor.toSafeJSON(),
    },
  });
});

// PUT /api/vendor/profile
export const updateVendorProfile = asyncHandler(async (req, res) => {
  assertNoRestrictedProfileFields(req.body);

  const user = await User.findById(req.vendor._id).populate(
    "assignedCity",
    "name state country code isActive vendorId"
  );

  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  const {
    firstName,
    lastName,
    phoneNumber,
    businessName,
    businessAddress,
    notificationPreferences,
  } = req.body;

  if (firstName !== undefined) user.firstName = String(firstName).trim();
  if (lastName !== undefined) user.lastName = String(lastName).trim();
  if (phoneNumber !== undefined) user.phoneNumber = String(phoneNumber).trim();

  if (!user.vendorProfile) {
    user.vendorProfile = {};
  }
  if (businessName !== undefined) {
    user.vendorProfile.businessName = String(businessName).trim();
  }
  if (businessAddress !== undefined) {
    user.vendorProfile.businessAddress = String(businessAddress).trim();
  }
  if (
    notificationPreferences &&
    typeof notificationPreferences === "object"
  ) {
    const currentPrefs = user.vendorProfile.notificationPreferences || {};
    user.vendorProfile.notificationPreferences = {
      orderAlerts:
        notificationPreferences.orderAlerts !== undefined
          ? Boolean(notificationPreferences.orderAlerts)
          : currentPrefs.orderAlerts ?? true,
      stockAlerts:
        notificationPreferences.stockAlerts !== undefined
          ? Boolean(notificationPreferences.stockAlerts)
          : currentPrefs.stockAlerts ?? true,
      paymentAlerts:
        notificationPreferences.paymentAlerts !== undefined
          ? Boolean(notificationPreferences.paymentAlerts)
          : currentPrefs.paymentAlerts ?? true,
      adminAnnouncements:
        notificationPreferences.adminAnnouncements !== undefined
          ? Boolean(notificationPreferences.adminAnnouncements)
          : currentPrefs.adminAnnouncements ?? true,
    };
  }

  await user.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Vendor profile updated successfully.",
    data: {
      user: user.toSafeJSON(),
    },
  });
});

// POST /api/vendor/profile/logo
export const uploadVendorBusinessLogo = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Please upload a logo image.");
  }

  const user = await User.findById(req.vendor._id).populate(
    "assignedCity",
    "name state country code isActive vendorId"
  );
  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  let logoUrl = "";
  let publicId = "";

  if (isCloudinaryConfigured()) {
    if (user.vendorProfile?.businessLogoPublicId) {
      try {
        await cloudinary.uploader.destroy(
          user.vendorProfile.businessLogoPublicId
        );
      } catch (err) {
        console.warn("Previous logo cleanup failed:", err.message);
      }
    }

    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `Cartify/Vendors/${req.cityId}/Logo`,
          resource_type: "image",
        },
        (error, uploadResult) => {
          if (error) return reject(error);
          return resolve(uploadResult);
        }
      );
      Readable.from(req.file.buffer).pipe(stream);
    });
    logoUrl = result.secure_url;
    publicId = result.public_id;
  } else {
    const uploadDir = path.resolve("uploads", "logos");
    await fs.mkdir(uploadDir, { recursive: true });
    const ext = MIME_TO_EXT[req.file.mimetype] || ".jpg";
    const fileName = `${crypto.randomUUID()}${ext}`;
    await fs.writeFile(path.join(uploadDir, fileName), req.file.buffer);
    const base = process.env.BASE_URL
      ? env.baseUrl.replace(/\/$/, "")
      : `${req.protocol}://${req.get("host")}`;
    logoUrl = `${base}/uploads/logos/${fileName}`;
  }

  if (!user.vendorProfile) user.vendorProfile = {};
  user.vendorProfile.businessLogo = logoUrl;
  user.vendorProfile.businessLogoPublicId = publicId;
  await user.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Business logo updated successfully.",
    data: {
      logoUrl,
      user: user.toSafeJSON(),
    },
  });
});

// PATCH /api/vendor/profile/change-password
export const changeVendorPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.vendor._id).select("+password");
  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Vendor not found.");
  }

  const matches = await user.comparePassword(currentPassword);
  if (!matches) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Current password is incorrect."
    );
  }

  user.password = newPassword;
  await user.save();

  await revokeAllUserSessions(user._id, {
    exceptJti: req.session?.jti || null,
    reason: "Vendor changed password",
    bumpTokenVersion: !req.session?.jti,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Password changed successfully.",
  });
});
