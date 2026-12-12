import { isNonEmptyString, isValidEmail, isValidObjectId } from "./validate.js";

const parsePinCodes = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

export const validateCityCreate = (req) => {
  const body = req.body || {};
  const errors = [];

  if (!isNonEmptyString(body.name)) {
    errors.push("City name is required");
  }

  if (body.launchDate !== undefined && body.launchDate !== null && body.launchDate !== "") {
    if (Number.isNaN(Date.parse(body.launchDate))) {
      errors.push("Invalid launchDate format");
    }
  }

  if (body.pinCodes !== undefined) {
    const pins = parsePinCodes(body.pinCodes);
    if (pins.some((p) => String(p).trim().length < 3)) {
      errors.push("Each PIN code must be at least 3 characters");
    }
  }

  if (body.vendorIds !== undefined) {
    if (!Array.isArray(body.vendorIds)) {
      errors.push("vendorIds must be an array");
    } else if (body.vendorIds.some((id) => !isValidObjectId(id))) {
      errors.push("All vendorIds must be valid IDs");
    }
  }

  if (body.newVendor && typeof body.newVendor === "object") {
    const nv = body.newVendor;
    if (!isNonEmptyString(nv.firstName)) {
      errors.push("New vendor first name is required");
    }
    if (!isNonEmptyString(nv.lastName)) {
      errors.push("New vendor last name is required");
    }
    if (!isValidEmail(nv.email)) {
      errors.push("New vendor valid email is required");
    }
    if (!isNonEmptyString(nv.password) || String(nv.password).length < 6) {
      errors.push("New vendor password must be at least 6 characters");
    }
    if (!isNonEmptyString(nv.businessName)) {
      errors.push("New vendor business name is required");
    }
    const nvRawComm = nv.commissionValue ?? nv.commissionRate;
    if (nvRawComm === undefined || nvRawComm === null || nvRawComm === "") {
      errors.push("New vendor commission must be specified by Super Admin");
    } else {
      const rate = Number(nvRawComm);
      const cType = nv.commissionType === "fixed" ? "fixed" : "percentage";
      if (Number.isNaN(rate) || rate < 0 || (cType === "percentage" && rate > 100)) {
        errors.push("New vendor commission is invalid");
      }
    }
  }

  return errors;
};

export const validateCityUpdate = (req) => {
  const body = req.body || {};
  const errors = [];

  if (body.name !== undefined && !isNonEmptyString(body.name)) {
    errors.push("City name cannot be empty");
  }

  if (body.launchDate !== undefined && body.launchDate !== null && body.launchDate !== "") {
    if (Number.isNaN(Date.parse(body.launchDate))) {
      errors.push("Invalid launchDate format");
    }
  }

  if (body.vendorIds !== undefined) {
    if (!Array.isArray(body.vendorIds)) {
      errors.push("vendorIds must be an array");
    } else if (body.vendorIds.some((id) => !isValidObjectId(id))) {
      errors.push("All vendorIds must be valid IDs");
    }
  }

  return errors;
};

export const validateCityStatusToggle = (req) => {
  const body = req.body || {};
  if (typeof body.isActive !== "boolean") {
    return ["isActive must be a boolean"];
  }
  return [];
};

export const validateCityVendorsAssign = (req) => {
  const body = req.body || {};
  if (!Array.isArray(body.vendorIds)) {
    return ["vendorIds must be an array"];
  }
  if (body.vendorIds.some((id) => !isValidObjectId(id))) {
    return ["All vendorIds must be valid IDs"];
  }
  return [];
};

const VENDOR_ACCOUNT_STATUSES = ["active", "suspended", "pending"];

export const validateVendorCreate = (req) => {
  const body = req.body || {};
  const errors = [];

  if (!isNonEmptyString(body.firstName)) {
    errors.push("First name is required");
  }
  if (!isNonEmptyString(body.lastName)) {
    errors.push("Last name is required");
  }
  if (!isNonEmptyString(body.businessName)) {
    errors.push("Business name is required");
  }
  if (!isValidEmail(body.email)) {
    errors.push("Valid email is required");
  }
  if (!isNonEmptyString(body.password) || String(body.password).length < 6) {
    errors.push("Password must be at least 6 characters");
  }
  if (body.assignedCity && !isValidObjectId(body.assignedCity)) {
    errors.push("assignedCity must be a valid City ID");
  }
  const rawComm = body.commissionValue ?? body.commissionRate;
  if (rawComm === undefined || rawComm === null || rawComm === "") {
    errors.push("Vendor commission is required");
  } else {
    const rate = Number(rawComm);
    const cType = body.commissionType === "fixed" ? "fixed" : "percentage";
    if (Number.isNaN(rate) || rate < 0) {
      errors.push("Commission value must be a non-negative number");
    } else if (cType === "percentage" && rate > 100) {
      errors.push("Percentage commissionRate must be between 0 and 100");
    }
  }
  if (
    body.accountStatus !== undefined &&
    !VENDOR_ACCOUNT_STATUSES.includes(String(body.accountStatus))
  ) {
    errors.push(`accountStatus must be one of: ${VENDOR_ACCOUNT_STATUSES.join(", ")}`);
  }

  return errors;
};

export const validateVendorUpdate = (req) => {
  const body = req.body || {};
  const errors = [];

  if (body.firstName !== undefined && !isNonEmptyString(body.firstName)) {
    errors.push("First name cannot be empty");
  }
  if (body.lastName !== undefined && !isNonEmptyString(body.lastName)) {
    errors.push("Last name cannot be empty");
  }
  if (body.email !== undefined && !isValidEmail(body.email)) {
    errors.push("Valid email is required");
  }
  if (
    body.assignedCity !== undefined &&
    body.assignedCity !== null &&
    body.assignedCity !== "" &&
    !isValidObjectId(body.assignedCity)
  ) {
    errors.push("assignedCity must be a valid City ID");
  }
  const rawComm = body.commissionValue ?? body.commissionRate;
  if (rawComm === undefined || rawComm === null || rawComm === "") {
    errors.push("Vendor commission is required");
  } else {
    const rate = Number(rawComm);
    const cType = body.commissionType === "fixed" ? "fixed" : "percentage";
    if (Number.isNaN(rate) || rate < 0) {
      errors.push("Commission value must be a non-negative number");
    } else if (cType === "percentage" && rate > 100) {
      errors.push("Percentage commissionRate must be between 0 and 100");
    }
  }
  if (
    body.accountStatus !== undefined &&
    !VENDOR_ACCOUNT_STATUSES.includes(String(body.accountStatus))
  ) {
    errors.push(`accountStatus must be one of: ${VENDOR_ACCOUNT_STATUSES.join(", ")}`);
  }

  return errors;
};

export const validateVendorStatusUpdate = (req) => {
  const body = req.body || {};
  const errors = [];

  if (
    body.accountStatus !== undefined &&
    !VENDOR_ACCOUNT_STATUSES.includes(String(body.accountStatus))
  ) {
    errors.push(`accountStatus must be one of: ${VENDOR_ACCOUNT_STATUSES.join(", ")}`);
  }
  if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
    errors.push("isActive must be a boolean");
  }
  if (body.isBlocked !== undefined && typeof body.isBlocked !== "boolean") {
    errors.push("isBlocked must be a boolean");
  }
  if (
    body.accountStatus === undefined &&
    body.isActive === undefined &&
    body.isBlocked === undefined
  ) {
    errors.push("Provide at least one of accountStatus, isActive, or isBlocked");
  }

  return errors;
};

export const validateVendorPermissionsUpdate = (req) => {
  const body = req.body || {};
  const keys = [
    "productManagement",
    "inventoryManagement",
    "orderManagement",
    "discountManagement",
    "analytics",
    "earnings",
    "canFeatureProducts",
  ];
  const errors = [];
  for (const key of keys) {
    if (body[key] !== undefined && typeof body[key] !== "boolean") {
      errors.push(`${key} must be a boolean`);
    }
  }
  return errors;
};

export const validateVendorCityChange = (req) => {
  const body = req.body || {};
  if (
    body.cityId !== null &&
    body.cityId !== "" &&
    !isValidObjectId(body.cityId)
  ) {
    return ["cityId must be a valid City ID or null"];
  }
  return [];
};

export const validateVendorResetPassword = (req) => {
  const body = req.body || {};
  if (!isNonEmptyString(body.password) || String(body.password).length < 6) {
    return ["New password must be at least 6 characters"];
  }
  return [];
};

export const validateAdminProductCreate = (req) => {
  const body = req.body || {};
  const errors = [];
  const title = body.Title ?? body.title;
  const price = body.Price ?? body.price ?? body.mrp;
  const salePrice = body.SalePrice ?? body.salePrice ?? body.sellingPrice;
  const stock = body.Stock ?? body.stock;
  const thumbnail = body.Thumbnail ?? body.thumbnail;
  const images = body.Images ?? body.images;

  if (!isNonEmptyString(title)) errors.push("Product name is required");
  if (price === undefined || Number.isNaN(Number(price)) || Number(price) < 0) {
    errors.push("Valid MRP (Price) is required");
  }
  if (salePrice !== undefined) {
    const sp = Number(salePrice);
    if (Number.isNaN(sp) || sp < 0) errors.push("Selling price cannot be negative");
    else if (price !== undefined && sp > Number(price)) {
      errors.push("Selling price cannot exceed MRP");
    }
  }
  if (
    stock === undefined ||
    Number.isNaN(Number(stock)) ||
    Number(stock) < 0 ||
    !Number.isInteger(Number(stock))
  ) {
    errors.push("Stock quantity must be a non-negative integer");
  }
  const hasImages = Array.isArray(images) && images.some(isNonEmptyString);
  if (!isNonEmptyString(thumbnail) && !hasImages) {
    errors.push("At least one product image is required");
  }
  if (!isValidObjectId(body.vendorId)) {
    errors.push("Valid vendorId is required");
  }
  return errors;
};

export const validateAdminProductApproval = (req) => {
  const body = req.body || {};
  const allowed = ["approved", "pending", "rejected"];
  if (!allowed.includes(String(body.approvalStatus || ""))) {
    return [`approvalStatus must be one of: ${allowed.join(", ")}`];
  }
  if (
    body.approvalStatus === "rejected" &&
    (!isNonEmptyString(body.rejectionReason) ||
      String(body.rejectionReason).trim().length < 3)
  ) {
    return ["Rejection reason is required (at least 3 characters)"];
  }
  return [];
};

export const validateAdminCategoryCreate = (req) => {
  const body = req.body || {};
  const errors = [];
  if (!isNonEmptyString(body.name)) errors.push("Category name is required");
  if (!isNonEmptyString(body.image)) errors.push("Category image URL is required");
  if (
    body.visibility !== undefined &&
    !["all", "selected_cities"].includes(String(body.visibility))
  ) {
    errors.push("visibility must be 'all' or 'selected_cities'");
  }
  if (body.cityIds !== undefined) {
    if (!Array.isArray(body.cityIds) || body.cityIds.some((id) => !isValidObjectId(id))) {
      errors.push("All cityIds must be valid City IDs");
    }
  }
  return errors;
};

export const validateAdminCategoryReorder = (req) => {
  const body = req.body || {};
  if (!Array.isArray(body.orders) || body.orders.length === 0) {
    return ["orders array is required"];
  }
  for (const item of body.orders) {
    if (!isValidObjectId(item?.id) || Number.isNaN(Number(item?.displayOrder))) {
      return ["Each item in orders must have a valid id and displayOrder"];
    }
  }
  return [];
};

export const validateAdminBannerCreate = (req) => {
  const body = req.body || {};
  const errors = [];
  if (!isNonEmptyString(body.imageUrl)) {
    errors.push("Desktop banner imageUrl is required");
  }
  if (
    body.redirectType !== undefined &&
    !["screen", "url", "product", "category"].includes(String(body.redirectType))
  ) {
    errors.push("redirectType must be screen, url, product, or category");
  }
  if (
    body.startDate &&
    body.expiryDate &&
    Date.parse(body.expiryDate) < Date.parse(body.startDate)
  ) {
    errors.push("Banner expiryDate must be after startDate");
  }
  return errors;
};

export const validateAdminCouponCreate = (req) => {
  const body = req.body || {};
  const errors = [];
  if (!isNonEmptyString(body.code)) {
    errors.push("Coupon code is required");
  }
  const type = body.discountType || "fixed";
  if (type !== "percentage" && type !== "fixed") {
    errors.push("discountType must be percentage or fixed");
  }
  const value = Number(body.discountValue ?? body.discountAmount);
  if (Number.isNaN(value) || value <= 0) {
    errors.push("Discount value must be greater than 0");
  }
  if (type === "percentage" && value > 100) {
    errors.push("Percentage discount cannot exceed 100");
  }
  if (!body.expiryDate || Number.isNaN(Date.parse(body.expiryDate))) {
    errors.push("Valid expiryDate is required");
  }
  if (
    body.startDate &&
    body.expiryDate &&
    Date.parse(body.expiryDate) < Date.parse(body.startDate)
  ) {
    errors.push("Offer expiryDate must be after startDate");
  }
  if (
    body.scope !== undefined &&
    !["global", "city", "category", "product"].includes(String(body.scope))
  ) {
    errors.push("scope must be global, city, category, or product");
  }
  return errors;
};
