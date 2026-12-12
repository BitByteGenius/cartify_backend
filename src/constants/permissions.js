export const ADMIN_ROLES = [
  "super_admin",
  "city_admin",
  "operations_manager",
  "finance_manager",
  "support_manager",
];

export const ADMIN_PERMISSIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "finance",
];

export const ROLE_DEFAULT_PERMISSIONS = {
  super_admin: ["*"],
  city_admin: ["view", "create", "edit", "approve"],
  operations_manager: ["view", "create", "edit", "approve"],
  finance_manager: ["view", "finance", "approve"],
  support_manager: ["view", "edit"],
};

export const resolveEffectivePermissions = (user) => {
  if (!user || user.role !== "admin") return [];
  const adminRole = user.adminProfile?.adminRole || "super_admin";
  if (adminRole === "super_admin") return ["*"];
  const explicit = Array.isArray(user.adminProfile?.permissions)
    ? user.adminProfile.permissions
    : [];
  if (explicit.length > 0) return explicit;
  return ROLE_DEFAULT_PERMISSIONS[adminRole] || ["view"];
};

export const hasAdminPermission = (user, requiredPermission) => {
  const effective = resolveEffectivePermissions(user);
  if (effective.includes("*")) return true;
  if (!requiredPermission) return true;
  return effective.includes(requiredPermission);
};
