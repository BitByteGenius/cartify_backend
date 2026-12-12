import "dotenv/config";

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  isProduction: process.env.NODE_ENV === "production",
  baseUrl: process.env.BASE_URL || `http://localhost:${process.env.PORT || 5000}`,
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:3000",
  mongoUri: process.env.MONGODB_URI || "",
  jwtSecret: process.env.JWT_SECRET || "",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "30d",
  emailUser: process.env.EMAIL_USER || "",
  emailPassword: process.env.EMAIL_PASSWORD || "",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
  corsOrigin: process.env.CORS_ORIGIN || "*",
  superAdminEmail: (process.env.SUPER_ADMIN_EMAIL || "").trim().toLowerCase(),
  superAdminPassword: process.env.SUPER_ADMIN_PASSWORD || "",
  superAdminFirstName: (process.env.SUPER_ADMIN_FIRST_NAME || "Super").trim(),
  superAdminLastName: (process.env.SUPER_ADMIN_LAST_NAME || "Admin").trim(),
  marketplaceName: (process.env.MARKETPLACE_NAME || "OjiKart").trim(),
  supportEmail: (process.env.SUPPORT_EMAIL || "").trim(),
  supportPhone: (process.env.SUPPORT_PHONE || "").trim(),
};

export const validateEnv = () => {
  const required = [
    ["MONGODB_URI", env.mongoUri],
    ["JWT_SECRET", env.jwtSecret],
  ];

  const missing = required
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`
    );
  }
};

export const isEmailConfigured = () =>
  Boolean(env.emailUser && env.emailPassword);

export const isCloudinaryConfigured = () =>
  Boolean(
    env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret
  );

export default env;
