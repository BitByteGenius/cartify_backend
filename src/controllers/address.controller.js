import User from "../models/user.model.js";
import mongoose from "mongoose";

// ======================================================
// GET ALL ADDRESSES
// Returns all addresses of the logged-in user.
// ======================================================
export const getAddresses = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("addresses");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    res.status(200).json({
      success: true,
      data: user.addresses,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ======================================================
// ADD NEW ADDRESS
// Adds a new address to the user's address list.
// ======================================================
export const addAddress = async (req, res) => {
  try {

    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    // If this is the first address, make it default.
    const isFirstAddress = user.addresses.length === 0;

    const address = {
      name: req.body.name,
      phoneNumber: req.body.phoneNumber,
      street: req.body.street,
      city: req.body.city,
      state: req.body.state,
      country: req.body.country,
      postalCode: req.body.postalCode,
      selectedAddress:
        req.body.selectedAddress ?? isFirstAddress,
    };

    // If new address is default, remove default from others.
    if (address.selectedAddress) {
      user.addresses.forEach((item) => {
        item.selectedAddress = false;
      });
    }

    user.addresses.push(address);

    await user.save();

    res.status(201).json({
      success: true,
      message: "Address added successfully.",
      data: user.addresses,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ======================================================
// UPDATE ADDRESS
// Updates an existing address.
// ======================================================
export const updateAddress = async (req, res) => {
  try {

    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    const address = user.addresses.id(req.params.id);

    if (!address) {
      return res.status(404).json({
        success: false,
        message: "Address not found.",
      });
    }

    Object.keys(req.body).forEach((key) => {
      address[key] = req.body[key];
    });

    await user.save();

    res.status(200).json({
      success: true,
      message: "Address updated successfully.",
      data: address,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ======================================================
// DELETE ADDRESS
// Removes an address from the user's account.
// ======================================================
export const deleteAddress = async (req, res) => {
  try {

    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    user.addresses.pull({
      _id: new mongoose.Types.ObjectId(req.params.id),
    });

    await user.save();

    res.status(200).json({
      success: true,
      message: "Address deleted successfully.",
      data: user.addresses,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// ======================================================
// SELECT DEFAULT ADDRESS
// Marks one address as the default address.
// ======================================================
export const selectAddress = async (req, res) => {
  try {

    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    let found = false;

    user.addresses.forEach((address) => {
      if (address._id.toString() === req.params.id) {
        address.selectedAddress = true;
        found = true;
      } else {
        address.selectedAddress = false;
      }
    });

    if (!found) {
      return res.status(404).json({
        success: false,
        message: "Address not found.",
      });
    }

    await user.save();

    res.status(200).json({
      success: true,
      message: "Default address updated successfully.",
      data: user.addresses,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};