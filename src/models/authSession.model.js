import mongoose from "mongoose";

const authSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ["user", "vendor", "admin", "rider"],
      required: true,
    },
    jti: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    tokenFamily: {
      type: String,
      index: true,
    },
    refreshTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    previousRefreshTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    refreshExpiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    rotationCount: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ["active", "revoked", "failed"],
      default: "active",
      index: true,
    },
    ipAddress: {
      type: String,
      default: "",
      trim: true,
    },
    userAgent: {
      type: String,
      default: "",
      trim: true,
    },
    deviceLabel: {
      type: String,
      default: "Web Browser",
      trim: true,
    },
    failureReason: {
      type: String,
      default: "",
      trim: true,
    },
    loginAt: {
      type: Date,
      default: Date.now,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        ret.userId = String(ret.userId);
        delete ret.__v;
        delete ret.refreshTokenHash;
        delete ret.previousRefreshTokenHash;
        return ret;
      },
    },
  }
);

authSessionSchema.index({ userId: 1, loginAt: -1 });

const AuthSession = mongoose.model("AuthSession", authSessionSchema);

export default AuthSession;
