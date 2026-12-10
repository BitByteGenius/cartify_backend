import User from "../models/user.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { UPDATABLE_ADDRESS_FIELDS } from "../validations/address.validation.js";

const findUserOrFail = async (userId, selectFields = undefined) => {
  const query = User.findById(userId);
  if (selectFields) query.select(selectFields);
  const user = await query;
  if (!user) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "User not found.");
  }
  return user;
};

const clearSelectedFlag = (addresses) => {
  addresses.forEach((item) => {
    item.selectedAddress = false;
  });
};

// GET /api/users/address
export const getAddresses = asyncHandler(async (req, res) => {
  const user = await findUserOrFail(req.user.id, "addresses");
  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Addresses fetched successfully.",
    data: user.addresses,
  });
});

// POST /api/users/address
export const addAddress = asyncHandler(async (req, res) => {
  const user = await findUserOrFail(req.user.id);

  const isFirstAddress = user.addresses.length === 0;
  const shouldSelect = Boolean(req.body.selectedAddress ?? isFirstAddress);

  if (shouldSelect) {
    clearSelectedFlag(user.addresses);
  }

  user.addresses.push({
    name: req.body.name.trim(),
    phoneNumber: req.body.phoneNumber.trim(),
    street: req.body.street.trim(),
    city: req.body.city.trim(),
    state: req.body.state.trim(),
    country: req.body.country.trim(),
    postalCode: req.body.postalCode.trim(),
    selectedAddress: shouldSelect,
  });

  await user.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: "Address added successfully.",
    data: user.addresses,
  });
});

// PUT /api/users/address/:id
export const updateAddress = asyncHandler(async (req, res) => {
  const user = await findUserOrFail(req.user.id);
  const address = user.addresses.id(req.params.id);

  if (!address) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Address not found.");
  }

  if (req.body.selectedAddress === true) {
    clearSelectedFlag(user.addresses);
  }

  for (const field of UPDATABLE_ADDRESS_FIELDS) {
    if (req.body[field] !== undefined) {
      address[field] =
        typeof req.body[field] === "string"
          ? req.body[field].trim()
          : req.body[field];
    }
  }

  await user.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Address updated successfully.",
    data: address,
  });
});

// DELETE /api/users/address/:id
export const deleteAddress = asyncHandler(async (req, res) => {
  const user = await findUserOrFail(req.user.id);
  const address = user.addresses.id(req.params.id);

  if (!address) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Address not found.");
  }

  const wasSelected = address.selectedAddress;
  address.deleteOne();

  if (wasSelected && user.addresses.length > 0) {
    user.addresses[0].selectedAddress = true;
  }

  await user.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Address deleted successfully.",
    data: user.addresses,
  });
});

// PATCH /api/users/address/:id/select
export const selectAddress = asyncHandler(async (req, res) => {
  const user = await findUserOrFail(req.user.id);
  const target = user.addresses.id(req.params.id);

  if (!target) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "Address not found.");
  }

  clearSelectedFlag(user.addresses);
  target.selectedAddress = true;
  await user.save();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Default address updated successfully.",
    data: user.addresses,
  });
});
