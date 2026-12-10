import mongoose from "mongoose";
import ApiError from "../utils/apiError.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidEmail = (value) =>
  typeof value === "string" && EMAIL_REGEX.test(value.trim());

export const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim().length > 0;

export const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

export const validateRequest = (validatorFn) => (req, res, next) => {
  const errors = validatorFn(req);
  if (errors.length > 0) {
    return next(
      new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        errors[0],
        "VALIDATION_ERROR",
        errors
      )
    );
  }
  return next();
};

export const validateObjectIdParam = (paramName = "id") => (req, res, next) => {
  const value = req.params[paramName];
  if (!isValidObjectId(value)) {
    return next(
      new ApiError(HTTP_STATUS.BAD_REQUEST, `Invalid ${paramName} parameter`)
    );
  }
  return next();
};
