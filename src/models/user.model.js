import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import addressSchema from "./address.model.js";
import env from "../config/env.js";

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
      enum: ["user", "vendor", "admin", "rider"],
      default: "user",
    },

    // -------------------------
    // Customer Selected City (Marketplace city-wise isolation)
    // -------------------------
    selectedCityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      default: null,
      index: true,
    },

    // -------------------------
    // Vendor & City Assignment (Super Admin managed)
    // -------------------------
    assignedCity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "City",
      default: null,
    },

    vendorProfile: {
      type: new mongoose.Schema(
        {
          businessName: { type: String, trim: true, default: "" },
          businessAddress: { type: String, trim: true, default: "" },
          businessLogo: { type: String, default: "" },
          businessLogoPublicId: { type: String, default: "" },
          accountStatus: {
            type: String,
            enum: ["active", "suspended", "pending"],
            default: "active",
          },
          commissionRate: { type: Number, default: 10, min: 0, max: 100 },
          commissionType: {
            type: String,
            enum: ["percentage", "fixed"],
            default: "percentage",
          },
          commissionValue: { type: Number, default: 10, min: 0 },
          useCustomCommission: { type: Boolean, default: true },
          canFeatureProducts: { type: Boolean, default: true },
          canManageDiscounts: { type: Boolean, default: true },
          permissions: {
            type: new mongoose.Schema(
              {
                productManagement: { type: Boolean, default: true },
                inventoryManagement: { type: Boolean, default: true },
                orderManagement: { type: Boolean, default: true },
                discountManagement: { type: Boolean, default: true },
                analytics: { type: Boolean, default: true },
                earnings: { type: Boolean, default: true },
              },
              { _id: false }
            ),
            default: () => ({
              productManagement: true,
              inventoryManagement: true,
              orderManagement: true,
              discountManagement: true,
              analytics: true,
              earnings: true,
            }),
          },
          documents: {
            type: [
              new mongoose.Schema(
                {
                  name: { type: String, trim: true, default: "" },
                  url: { type: String, trim: true, default: "" },
                },
                { _id: false }
              ),
            ],
            default: [],
          },
          bankDetails: {
            type: new mongoose.Schema(
              {
                accountHolderName: { type: String, trim: true, default: "" },
                accountNumber: { type: String, trim: true, default: "" },
                ifscCode: { type: String, trim: true, default: "" },
                bankName: { type: String, trim: true, default: "" },
                upiId: { type: String, trim: true, default: "" },
              },
              { _id: false }
            ),
            default: null,
          },
          notificationPreferences: {
            type: new mongoose.Schema(
              {
                orderAlerts: { type: Boolean, default: true },
                stockAlerts: { type: Boolean, default: true },
                paymentAlerts: { type: Boolean, default: true },
                adminAnnouncements: { type: Boolean, default: true },
              },
              { _id: false }
            ),
            default: () => ({
              orderAlerts: true,
              stockAlerts: true,
              paymentAlerts: true,
              adminAnnouncements: true,
            }),
          },
        },
        { _id: false }
      ),
      default: null,
    },

    riderProfile: {
      type: new mongoose.Schema(
        {
          vehicleType: {
            type: String,
            enum: ["bike", "scooter", "bicycle", "van", "other"],
            default: "bike",
          },
          vehicleNumber: { type: String, trim: true, default: "" },
          licenseNumber: { type: String, trim: true, default: "" },
          availabilityStatus: {
            type: String,
            enum: ["available", "on_delivery", "offline", "suspended"],
            default: "offline",
          },
          isVerified: { type: Boolean, default: true },
          rating: { type: Number, default: 5, min: 0, max: 5 },
          notes: { type: String, trim: true, default: "" },
        },
        { _id: false }
      ),
      default: undefined,
    },

    // -------------------------
    // Admin Role & RBAC Profile (Super Admin managed)
    // -------------------------
    adminProfile: {
      type: new mongoose.Schema(
        {
          adminRole: {
            type: String,
            enum: [
              "super_admin",
              "city_admin",
              "operations_manager",
              "finance_manager",
              "support_manager",
            ],
            default: "super_admin",
          },
          permissions: {
            type: [String],
            default: [],
          },
          assignedCityIds: {
            type: [mongoose.Schema.Types.ObjectId],
            ref: "City",
            default: [],
          },
          twoFactorEnabled: {
            type: Boolean,
            default: false,
          },
          twoFactorCodeHash: {
            type: String,
            select: false,
            default: "",
          },
          twoFactorCodeExpires: {
            type: Date,
            select: false,
            default: null,
          },
          lastLoginAt: {
            type: Date,
            default: null,
          },
        },
        { _id: false }
      ),
      default: null,
    },

    // -------------------------
    // Account Status
    // Allows Admin to Disable or Block User
    // -------------------------
    isActive: {
      type: Boolean,
      default: true,
    },

    isBlocked: {
      type: Boolean,
      default: false,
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

    // ======================================================
    // SECURITY, SESSION VERSIONING & BRUTE-FORCE LOCKOUT
    // ======================================================
    tokenVersion: {
      type: Number,
      default: 0,
    },

    passwordChangedAt: {
      type: Date,
      default: null,
    },

    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,
    },

    lockUntil: {
      type: Date,
      default: null,
      select: false,
    },

    lastFailedLoginAt: {
      type: Date,
      default: null,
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

  this.password = await bcrypt.hash(this.password, env.bcryptSaltRounds);
  this.passwordChangedAt = new Date();
});

// ======================================================
// COMPARE ENTERED PASSWORD WITH HASHED PASSWORD
// Used during Login
// ======================================================

userSchema.methods.comparePassword = async function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

userSchema.methods.isAccountLocked = function () {
  return Boolean(
    this.lockUntil && new Date(this.lockUntil).getTime() > Date.now()
  );
};

userSchema.methods.registerFailedLogin = async function () {
  const now = Date.now();
  const lockExpired =
    this.lockUntil && new Date(this.lockUntil).getTime() <= now;
  const attempts = lockExpired ? 1 : Number(this.failedLoginAttempts || 0) + 1;

  this.failedLoginAttempts = attempts;
  this.lastFailedLoginAt = new Date(now);
  this.lockUntil =
    attempts >= env.maxFailedLoginAttempts
      ? new Date(now + env.accountLockMinutes * 60 * 1000)
      : null;

  if (typeof this.save === "function") {
    await this.save();
  }
  return {
    failedLoginAttempts: this.failedLoginAttempts,
    lockUntil: this.lockUntil,
    isLocked: Boolean(this.lockUntil),
  };
};

userSchema.methods.resetFailedLogins = async function () {
  if (
    !this.failedLoginAttempts &&
    !this.lockUntil &&
    !this.lastFailedLoginAt
  ) {
    return;
  }
  this.failedLoginAttempts = 0;
  this.lockUntil = null;
  this.lastFailedLoginAt = null;
  if (typeof this.save === "function") {
    await this.save();
  }
};

userSchema.index({ role: 1, assignedCity: 1 });

userSchema.methods.toSafeJSON = function () {
  const safe = {
    id: this._id,
    firstName: this.firstName,
    lastName: this.lastName,
    username: this.username,
    email: this.email,
    phoneNumber: this.phoneNumber,
    profilePicture: this.profilePicture,
    addresses: this.addresses,
    role: this.role,
    isActive: this.isActive,
    isBlocked: Boolean(this.isBlocked),
    isEmailVerified: this.isEmailVerified,
    selectedCityId: this.selectedCityId
      ? String(this.selectedCityId._id || this.selectedCityId)
      : null,
  };

  if (this.role === "admin") {
    safe.adminProfile = this.adminProfile
      ? {
          adminRole: this.adminProfile.adminRole || "super_admin",
          permissions: this.adminProfile.permissions || [],
          assignedCityIds: (this.adminProfile.assignedCityIds || []).map((id) =>
            String(id)
          ),
          twoFactorEnabled: Boolean(this.adminProfile.twoFactorEnabled),
          lastLoginAt: this.adminProfile.lastLoginAt || null,
        }
      : {
          adminRole: "super_admin",
          permissions: ["*"],
          assignedCityIds: [],
          twoFactorEnabled: false,
          lastLoginAt: null,
        };
  }

  if (
    this.role === "vendor" ||
    this.role === "rider" ||
    this.assignedCity ||
    this.vendorProfile
  ) {
    safe.isActive = this.isActive;
    if (
      this.assignedCity &&
      typeof this.assignedCity === "object" &&
      this.assignedCity.name !== undefined
    ) {
      safe.assignedCity = {
        id: String(this.assignedCity._id),
        name: this.assignedCity.name,
        state: this.assignedCity.state || "",
        country: this.assignedCity.country || "India",
        code: this.assignedCity.code || "",
        isActive: Boolean(this.assignedCity.isActive),
      };
    } else {
      safe.assignedCity = this.assignedCity ? String(this.assignedCity) : null;
    }
    if (this.role === "vendor" || this.vendorProfile) {
      safe.vendorProfile = this.vendorProfile || null;
    }
  }

  if (this.role === "rider" && this.riderProfile) {
    safe.riderProfile = {
      vehicleType: this.riderProfile.vehicleType || "bike",
      vehicleNumber: this.riderProfile.vehicleNumber || "",
      licenseNumber: this.riderProfile.licenseNumber || "",
      availabilityStatus: this.riderProfile.availabilityStatus || "offline",
      isVerified: Boolean(this.riderProfile.isVerified),
      rating: Number(this.riderProfile.rating ?? 5),
      notes: this.riderProfile.notes || "",
    };
  }

  return safe;
};

// ======================================================
// EXPORT USER MODEL
// ======================================================

const User = mongoose.model("User", userSchema);

export default User;