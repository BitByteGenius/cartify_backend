import { Readable } from "stream";
import City from "../models/city.model.js";
import User from "../models/user.model.js";
import cloudinary from "../config/cloudinary.js";
import { isCloudinaryConfigured } from "../config/env.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { extractAllowedProfileUpdates } from "../validations/user.validation.js";

const applyProfileUpdates = async (userId, body, successMessage, res) => {
  const updates = extractAllowedProfileUpdates(body);

  const user = await User.findByIdAndUpdate(userId, updates, {
    new: true,
    runValidators: true,
  });

  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "User not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: successMessage,
    data: user.toSafeJSON(),
  });
};

// GET /api/users/profile
export const getUserProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);

  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "User not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Profile fetched successfully.",
    data: user.toSafeJSON(),
  });
});

// PUT /api/users/profile
export const updateProfile = asyncHandler(async (req, res) => {
  return applyProfileUpdates(
    req.user.id,
    req.body,
    "Profile updated successfully.",
    res
  );
});

// PATCH /api/users/profile
export const updateSingleField = asyncHandler(async (req, res) => {
  return applyProfileUpdates(
    req.user.id,
    req.body,
    "Field updated successfully.",
    res
  );
});

// PATCH /api/users/city
export const updateSelectedCity = asyncHandler(async (req, res) => {
  const { cityId } = req.body;
  const city = await City.findOne({ _id: cityId, isActive: true });
  if (!city) {
    throw new ApiError(
      HTTP_STATUS.BAD_REQUEST,
      "Selected city is unavailable or inactive."
    );
  }

  const user = await User.findByIdAndUpdate(
    req.user.id,
    { selectedCityId: city._id },
    { new: true }
  );
  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "User not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: `City set to ${city.name}.`,
    data: user.toSafeJSON(),
  });
});

// POST /api/users/profile/image
export const uploadProfileImage = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Please upload an image.");
  }

  if (!isCloudinaryConfigured()) {
    throw new ApiError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "Image upload service is not configured."
    );
  }

  const user = await User.findById(req.user.id);
  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "User not found.");
  }

  if (user.profilePicturePublicId) {
    try {
      await cloudinary.uploader.destroy(user.profilePicturePublicId);
    } catch (err) {
      console.warn("Previous Cloudinary image cleanup failed:", err.message);
    }
  }

  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "Users/Images/Profile",
        resource_type: "image",
      },
      (error, uploadResult) => {
        if (error) return reject(error);
        return resolve(uploadResult);
      }
    );

    Readable.from(req.file.buffer).pipe(stream);
  });

  user.profilePicture = result.secure_url;
  user.profilePicturePublicId = result.public_id;
  await user.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Profile image uploaded successfully.",
    imageUrl: result.secure_url,
    data: { imageUrl: result.secure_url },
  });
});

// DELETE /api/users/profile
export const deleteAccount = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "User not found.");
  }

  if (user.profilePicturePublicId && isCloudinaryConfigured()) {
    try {
      await cloudinary.uploader.destroy(user.profilePicturePublicId);
    } catch (err) {
      console.warn("Cloudinary asset cleanup on delete failed:", err.message);
    }
  }

  await user.deleteOne();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Account deleted successfully.",
  });
});
