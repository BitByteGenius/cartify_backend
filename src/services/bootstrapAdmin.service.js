import env from "../config/env.js";
import User from "../models/user.model.js";

/**
 * Ensures the primary Super Admin account configured via .env exists and
 * reflects the private SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD credentials.
 * Never logs credentials or seeds fallback passwords.
 */
export const ensureEnvSuperAdmin = async () => {
  const email = env.superAdminEmail;
  const password = env.superAdminPassword;

  if (!email || !password) {
    return null;
  }

  let adminUser = await User.findOne({ email }).select("+password");
  if (!adminUser) {
    const baseUsername =
      email.split("@")[0].replace(/[^a-z0-9_]/g, "") || "super_admin";
    adminUser = await User.create({
      firstName: env.superAdminFirstName,
      lastName: env.superAdminLastName,
      username: `${baseUsername}_admin`,
      email,
      password,
      phoneNumber: "",
      role: "admin",
      isActive: true,
      isBlocked: false,
      isEmailVerified: true,
      adminProfile: {
        adminRole: "super_admin",
        permissions: ["*"],
        assignedCityIds: [],
        twoFactorEnabled: false,
      },
    });
    return adminUser;
  }

  let modified = false;
  if (adminUser.role !== "admin") {
    adminUser.role = "admin";
    modified = true;
  }
  if (!adminUser.isActive || adminUser.isBlocked || !adminUser.isEmailVerified) {
    adminUser.isActive = true;
    adminUser.isBlocked = false;
    adminUser.isEmailVerified = true;
    modified = true;
  }
  if (
    !adminUser.adminProfile ||
    adminUser.adminProfile.adminRole !== "super_admin"
  ) {
    adminUser.adminProfile = {
      adminRole: "super_admin",
      permissions: ["*"],
      assignedCityIds: [],
      twoFactorEnabled: Boolean(adminUser.adminProfile?.twoFactorEnabled),
    };
    modified = true;
  }

  const passwordMatches = await adminUser.comparePassword(password);
  if (!passwordMatches) {
    adminUser.password = password;
    modified = true;
  }

  if (modified) {
    await adminUser.save();
  }

  return adminUser;
};
