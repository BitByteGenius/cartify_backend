import mongoose from "mongoose";

// ======================================================
// ADDRESS SCHEMA
// Embedded inside User Schema
// One user can have multiple addresses
// ======================================================

const addressSchema = new mongoose.Schema(
  {
    // Full Name
    name: {
      type: String,
      required: true,
      trim: true,
    },

    // Mobile Number
    phoneNumber: {
      type: String,
      required: true,
      trim: true,
    },

    // Street / House Number
    street: {
      type: String,
      required: true,
      trim: true,
    },

    // City
    city: {
      type: String,
      required: true,
      trim: true,
    },

    // State
    state: {
      type: String,
      required: true,
      trim: true,
    },

    // Country
    country: {
      type: String,
      required: true,
      trim: true,
    },

    // Postal / ZIP Code
    postalCode: {
      type: String,
      required: true,
      trim: true,
    },

    // Default Shipping Address
    selectedAddress: {
      type: Boolean,
      default: false,
    },

    // Address Creation Date
    dateTime: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: true,
  }
);

export default addressSchema;