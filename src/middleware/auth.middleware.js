import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import env from "../config/env.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";

export const protect = asyncHandler(async (req, res, next) => {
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
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "Invalid or expired token");
  }

  const user = await User.findById(decoded.id).populate(
    "assignedCity",
    "name state country code isActive vendorId"
  );

  if (!user) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, "User no longer exists");
  }

  if (!user.isActive) {
    throw new ApiError(HTTP_STATUS.FORBIDDEN, "Account is deactivated");
  }

  req.user = user;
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
