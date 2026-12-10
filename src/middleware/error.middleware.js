import multer from "multer";
import env from "../config/env.js";
import ApiError from "../utils/apiError.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";

export const notFound = (req, res, next) => {
  next(
    new ApiError(
      HTTP_STATUS.NOT_FOUND,
      `Route not found: ${req.method} ${req.originalUrl}`
    )
  );
};

export const errorHandler = (err, req, res, _next) => {
  let statusCode = err.statusCode || HTTP_STATUS.INTERNAL_SERVER_ERROR;
  let message = err.message || "Internal server error";
  let code = err.code;
  let details = err.details;

  if (err instanceof multer.MulterError) {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file exceeds the 5 MB limit."
        : err.message;
  } else if (err.name === "CastError") {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.name === "ValidationError") {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    details = Object.values(err.errors).map((e) => e.message);
    message = details.join(", ");
  } else if (err.code === 11000) {
    statusCode = HTTP_STATUS.CONFLICT;
    const fields = Object.keys(err.keyValue || {});
    message = fields.length
      ? `${fields.join(", ")} already exists`
      : "Duplicate value error";
  } else if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
    statusCode = HTTP_STATUS.UNAUTHORIZED;
    message = "Invalid or expired token";
  }

  if (statusCode >= 500) {
    console.error("Server Error:", err);
  }

  const response = {
    success: false,
    message,
  };

  if (code) response.code = code;
  if (details) response.details = details;
  if (!env.isProduction && err.stack && statusCode >= 500) {
    response.stack = err.stack;
  }

  return res.status(statusCode).json(response);
};
