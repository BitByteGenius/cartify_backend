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
      enum: ["user", "vendor", "admin"],
      default: "user",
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
          canFeatureProducts: { type: Boolean, default: true },
          canManageDiscounts: { type: Boolean, default: true },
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

userSchema.index(
  { assignedCity: 1 },
  {
    unique: true,
    partialFilterExpression: {
      role: "vendor",
      assignedCity: { $type: "objectId" },
    },
  }
);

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
    isEmailVerified: this.isEmailVerified,
  };

  if (this.role === "vendor" || this.assignedCity || this.vendorProfile) {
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
    safe.vendorProfile = this.vendorProfile || null;
  }

  return safe;
};

// ======================================================
// EXPORT USER MODEL
// ======================================================

const User = mongoose.model("User", userSchema);

export default User;