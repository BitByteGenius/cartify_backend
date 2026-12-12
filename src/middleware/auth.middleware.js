import User from "../models/user.model.js";
import AuthSession from "../models/authSession.model.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import { hasAdminPermission } from "../constants/permissions.js";
import { verifyAccessToken } from "../utils/generateToken.js";
import { createSecurityRateLimiter } from "./security.middleware.js";

export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  maxRequests = 30,
  keyByIdentifier = true,
} = {}) =>
  createSecurityRateLimiter({
    windowMs,
    max: maxRequests,
    keyByIdentifier,
    message: "Too many requests. Please wait a moment and try again.",
  });

export const protect = asyncHandler(async (req, _res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer ")
  ) {
    token = req.headers.authorization.split(" ")[1];
  } else if (req.cookies?.token) {
    token = req.cookies.token;
  }

  if (!token) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Authentication required");
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (error) {
    if (error?.name === "TokenExpiredError") {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Access token expired");
    }
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid or expired token");
  }

  if (decoded?.type && decoded.type !== "access") {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid access token type");
  }

  if (decoded.jti) {
    const session = await AuthSession.findOne({
      jti: decoded.jti,
      userId: decoded.id,
    });
    if (!session || session.status !== "active") {
      throw new ApiError(
        HTTP_STATUS.UNAUTHORIZED,
        "Session has been revoked or expired"
      );
    }
    req.session = session;
    const now = Date.now();
    if (
      !session.lastSeenAt ||
      now - new Date(session.lastSeenAt).getTime() > 60 * 1000
    ) {
      session.lastSeenAt = new Date(now);
      session.save().catch(() => {});
    }
  }

  const user = await User.findById(decoded.id).populate(
    "assignedCity",
    "name state country code isActive vendorId"
  );

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "User no longer exists");
  }

  if (decoded.role && decoded.role !== user.role) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Session role mismatch");
  }

  if (Number(decoded.tv ?? 0) !== Number(user.tokenVersion ?? 0)) {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Session has been invalidated. Please sign in again."
    );
  }

  if (
    !req.session &&
    user.passwordChangedAt &&
    decoded.iat &&
    decoded.iat * 1000 < new Date(user.passwordChangedAt).getTime() - 1000
  ) {
    throw new ApiError(
      HTTP_STATUS.UNAUTHORIZED,
      "Password was changed recently. Please sign in again."
    );
  }

  if (!user.isActive) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, "Account is deactivated");
  }

  if (user.isBlocked) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, "Account is blocked");
  }

  req.user = user;
  req.authTokenClaims = decoded;
  next();
});

export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(
        new ApiError(
          HTTP_STATUS.FORBIDDEN,
          "You do not have permission to perform this action."
        )
      );
    }
    return next();
  };
};

export const authorizeAdmin = (req, _res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Access denied. Administrator account required."
      )
    );
  }
  return next();
};

export const requirePermission = (permission) => {
  return (req, _res, next) => {
    if (!req.user || req.user.role !== "admin") {
      return next(
        new ApiError(
          HTTP_STATUS.FORBIDDEN,
          "Access denied. Administrator account required."
        )
      );
    }
    if (!hasAdminPermission(req.user, permission)) {
      return next(
        new ApiError(
          HTTP_STATUS.FORBIDDEN,
          `Missing required permission: ${permission}`
        )
      );
    }
    return next();
  };
};

export const requireSuperAdmin = (req, _res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Access denied. Administrator account required."
      )
    );
  }
  const adminRole = req.user.adminProfile?.adminRole || "super_admin";
  if (adminRole !== "super_admin") {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Only Super Admin can perform this action."
      )
    );
  }
  return next();
};

export const requireVendorCity = (req, _res, next) => {
  if (!req.user || req.user.role !== "vendor") {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Access denied. Vendor account required."
      )
    );
  }

  const accountStatus = req.user.vendorProfile?.accountStatus || "active";
  if (accountStatus === "suspended") {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Your vendor account is suspended. Please contact Super Admin."
      )
    );
  }
  if (accountStatus === "pending") {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Your vendor account is pending Super Admin approval."
      )
    );
  }

  const city = req.user.assignedCity;
  if (!city || !city._id) {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "No city assigned to this vendor. Please contact Super Admin."
      )
    );
  }

  if (city.isActive === false) {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "Your assigned city is currently inactive. Please contact Super Admin."
      )
    );
  }

  if (city.vendorId && String(city.vendorId) !== String(req.user._id)) {
    return next(
      new ApiError(
        HTTP_STATUS.FORBIDDEN,
        "City vendor assignment mismatch. Please contact Super Admin."
      )
    );
  }

  req.vendor = req.user;
  req.cityId = city._id;
  return next();
};

export const requireVendorPermission = (permissionKey) => {
  return (req, _res, next) => {
    const vendor = req.vendor || req.user;
    if (!vendor || vendor.role !== "vendor") {
      return next(
        new ApiError(
          HTTP_STATUS.FORBIDDEN,
          "Access denied. Vendor account required."
        )
      );
    }
    const perms = vendor.vendorProfile?.permissions;
    if (perms && perms[permissionKey] === false) {
      return next(
        new ApiError(
          HTTP_STATUS.FORBIDDEN,
          `Module '${permissionKey}' is disabled for your vendor account by Super Admin.`
        )
      );
    }
    return next();
  };
};
