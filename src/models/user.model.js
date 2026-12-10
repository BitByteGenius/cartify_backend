import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import addressSchema from "./address.model.js";

// ======================================================
// USER SCHEMA
// Stores all user-related information
// ======================================================

const userSchema = new mongoose.Schema(
  {
    // -------------------------
    // Basic Information
    // -------------------------
    firstName: {
      type: String,
      required: true,
      trim: true,
    },

    lastName: {
      type: String,
      required: true,
      trim: true,
    },

    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    // -------------------------
    // Login Password
    // Password is hidden by default
    // (select: false)
    // -------------------------
    password: {
      type: String,
      required: true,
      minlength: 6,
      select: false,
    },

    // -------------------------
    // Contact Information
    // -------------------------
    phoneNumber: {
      type: String,
      default: "",
    },

    // -------------------------
    // Profile Image
    // Cloudinary Image URL
    // -------------------------
    profilePicture: {
      type: String,
      default: "",
    },

    profilePicturePublicId: {
     type: String,
     default: "",
    },

    // -------------------------
    // User Addresses
    // Embedded Address Schema
    // One user can have multiple addresses
    // -------------------------
    addresses: {
      type: [addressSchema],
      default: [],
    },

    // -------------------------
    // User Role
    // Used for Authorization
    // -------------------------
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },

    // -------------------------
    // Account Status
    // Allows Admin to Disable User
    // -------------------------
    isActive: {
      type: Boolean,
      default: true,
    },

    // ======================================================
    // EMAIL VERIFICATION
    // ======================================================

    // True after user verifies email
    isEmailVerified: {
      type: Boolean,
      default: false,
    },

    // Verification token sent by email
    emailVerificationToken: {
      type: String,
      select: false,
    },

    // Token expiry time
    emailVerificationExpires: {
      type: Date,
      select: false,
    },

    // ======================================================
    // PASSWORD RESET
    // ======================================================

    // Reset password token
    passwordResetToken: {
      type: String,
      select: false,
    },

    // Reset token expiry
    passwordResetExpires: {
      type: Date,
      select: false,
    },
  },

  // Automatically adds:
  // createdAt
  // updatedAt
  {
    timestamps: true,
  }
);

// ======================================================
// HASH PASSWORD BEFORE SAVING
// Runs only when password is changed
// ======================================================

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  this.password = await bcrypt.hash(this.password, 12);
});

// ======================================================
// COMPARE ENTERED PASSWORD WITH HASHED PASSWORD
// Used during Login
// ======================================================

userSchema.methods.comparePassword = async function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

userSchema.methods.toSafeJSON = function () {
  return {
    id: this._id,
    firstName: this.firstName,
    lastName: this.lastName,
    username: this.username,
    email: this.email,
    phoneNumber: this.phoneNumber,
    profilePicture: this.profilePicture,
    addresses: this.addresses,
    role: this.role,
    isEmailVerified: this.isEmailVerified,
  };
};

// ======================================================
// EXPORT USER MODEL
// ======================================================

const User = mongoose.model("User", userSchema);

export default User;