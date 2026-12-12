import express from "express";
import {
  vendorLogin,
  refreshVendorSession,
  getVendorSession,
  vendorLogout,
  vendorLogoutAll,
  getVendorSessions,
  revokeVendorSession,
} from "../controllers/vendorAuth.controller.js";
import { getVendorDashboard } from "../controllers/vendorDashboard.controller.js";
import {
  getVendorProducts,
  getVendorProductById,
  createVendorProduct,
  updateVendorProduct,
  toggleVendorProductStatus,
  deleteVendorProduct,
  uploadVendorProductImages,
} from "../controllers/vendorProduct.controller.js";
import { getVendorCategories } from "../controllers/vendorCategory.controller.js";
import {
  getVendorInventory,
  adjustVendorStock,
  getVendorStockHistory,
} from "../controllers/vendorInventory.controller.js";
import {
  getVendorOrders,
  getVendorOrderById,
  acceptVendorOrder,
  rejectVendorOrder,
  updateVendorOrderStatus,
  getVendorOrderInvoice,
} from "../controllers/vendorOrder.controller.js";
import {
  getVendorEarnings,
  getVendorEarningsReport,
} from "../controllers/vendorFinance.controller.js";
import { getVendorAnalytics } from "../controllers/vendorAnalytics.controller.js";
import {
  getVendorOffers,
  upsertVendorOffer,
  toggleVendorOffer,
} from "../controllers/vendorOffer.controller.js";
import {
  getVendorNotifications,
  markVendorNotificationRead,
  markAllVendorNotificationsRead,
} from "../controllers/vendorNotification.controller.js";
import {
  getVendorProfile,
  updateVendorProfile,
  uploadVendorBusinessLogo,
  changeVendorPassword,
} from "../controllers/vendorProfile.controller.js";
import {
  forgotPassword,
  resetPassword,
} from "../controllers/auth.controller.js";
import {
  authorize,
  protect,
  requireVendorCity,
  requireVendorPermission,
} from "../middleware/auth.middleware.js";
import upload from "../middleware/upload.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";
import {
  validateEmailOnly,
  validateRefreshToken,
  validateResetPassword,
  validateVendorLogin,
} from "../validations/auth.validation.js";
import { authEndpointLimiter } from "../middleware/security.middleware.js";
import {
  validateProductStatusToggle,
  validateStockAdjustment,
  validateVendorOffer,
  validateVendorOrderReject,
  validateVendorOrderStatusUpdate,
  validateVendorProductCreate,
  validateVendorProductUpdate,
} from "../validations/shop.validation.js";
import { validateVendorChangePassword } from "../validations/user.validation.js";

const router = express.Router();

// Vendor Authentication
router.post(
  "/auth/login",
  authEndpointLimiter,
  validateRequest(validateVendorLogin),
  vendorLogin
);
router.post(
  "/auth/refresh",
  authEndpointLimiter,
  validateRequest(validateRefreshToken),
  refreshVendorSession
);
router.get(
  "/auth/me",
  protect,
  authorize("vendor"),
  requireVendorCity,
  getVendorSession
);
router.post("/auth/logout", protect, authorize("vendor"), vendorLogout);
router.post("/auth/logout-all", protect, authorize("vendor"), vendorLogoutAll);
router.get("/auth/sessions", protect, authorize("vendor"), getVendorSessions);
router.delete(
  "/auth/sessions/:sessionId",
  protect,
  authorize("vendor"),
  validateObjectIdParam("sessionId"),
  revokeVendorSession
);
router.post(
  "/auth/forgot-password",
  authEndpointLimiter,
  validateRequest(validateEmailOnly),
  forgotPassword
);
router.patch(
  "/auth/reset-password/:token",
  authEndpointLimiter,
  validateRequest(validateResetPassword),
  resetPassword
);
router.post(
  "/auth/reset-password",
  authEndpointLimiter,
  validateRequest(validateResetPassword),
  resetPassword
);

// Vendor Dashboard
router.get(
  "/dashboard",
  protect,
  authorize("vendor"),
  requireVendorCity,
  getVendorDashboard
);

// Vendor Approved Categories (read-only)
router.get(
  "/categories",
  protect,
  authorize("vendor"),
  requireVendorCity,
  getVendorCategories
);

// Vendor Inventory & Stock History
router.get(
  "/inventory",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("inventoryManagement"),
  getVendorInventory
);
router.get(
  "/inventory/history",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("inventoryManagement"),
  getVendorStockHistory
);
router.get(
  "/inventory/:productId/history",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("inventoryManagement"),
  validateObjectIdParam("productId"),
  getVendorStockHistory
);
router.patch(
  "/inventory/:productId/adjust",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("inventoryManagement"),
  validateObjectIdParam("productId"),
  validateRequest(validateStockAdjustment),
  adjustVendorStock
);

// Vendor Product Management (city & vendor scoped)
router.post(
  "/products/upload-images",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("productManagement"),
  upload.array("images", 5),
  uploadVendorProductImages
);
router.get(
  "/products",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("productManagement"),
  getVendorProducts
);
router.get(
  "/products/:id",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("productManagement"),
  validateObjectIdParam("id"),
  getVendorProductById
);
router.post(
  "/products",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("productManagement"),
  validateRequest(validateVendorProductCreate),
  createVendorProduct
);
router.put(
  "/products/:id",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("productManagement"),
  validateObjectIdParam("id"),
  validateRequest(validateVendorProductUpdate),
  updateVendorProduct
);
router.patch(
  "/products/:id/status",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("productManagement"),
  validateObjectIdParam("id"),
  validateRequest(validateProductStatusToggle),
  toggleVendorProductStatus
);
router.delete(
  "/products/:id",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("productManagement"),
  validateObjectIdParam("id"),
  deleteVendorProduct
);

// Vendor Order Management
router.get(
  "/orders",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("orderManagement"),
  getVendorOrders
);
router.get(
  "/orders/:id",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("orderManagement"),
  validateObjectIdParam("id"),
  getVendorOrderById
);
router.get(
  "/orders/:id/invoice",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("orderManagement"),
  validateObjectIdParam("id"),
  getVendorOrderInvoice
);
router.patch(
  "/orders/:id/accept",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("orderManagement"),
  validateObjectIdParam("id"),
  acceptVendorOrder
);
router.patch(
  "/orders/:id/reject",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("orderManagement"),
  validateObjectIdParam("id"),
  validateRequest(validateVendorOrderReject),
  rejectVendorOrder
);
router.patch(
  "/orders/:id/status",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("orderManagement"),
  validateObjectIdParam("id"),
  validateRequest(validateVendorOrderStatusUpdate),
  updateVendorOrderStatus
);

// Vendor Earnings & Finance (read-only; settlements managed by Super Admin)
router.get(
  "/earnings",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("earnings"),
  getVendorEarnings
);
router.get(
  "/earnings/report",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("earnings"),
  getVendorEarningsReport
);

// Vendor Analytics & Reports
router.get(
  "/analytics",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("analytics"),
  getVendorAnalytics
);

// Vendor Product-Level Offers & Discounts
router.get(
  "/offers",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("discountManagement"),
  getVendorOffers
);
router.put(
  "/offers/:productId",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("discountManagement"),
  validateObjectIdParam("productId"),
  validateRequest(validateVendorOffer),
  upsertVendorOffer
);
router.patch(
  "/offers/:productId/toggle",
  protect,
  authorize("vendor"),
  requireVendorCity,
  requireVendorPermission("discountManagement"),
  validateObjectIdParam("productId"),
  validateRequest(validateProductStatusToggle),
  toggleVendorOffer
);

// Vendor Notification Center
router.get(
  "/notifications",
  protect,
  authorize("vendor"),
  requireVendorCity,
  getVendorNotifications
);
router.patch(
  "/notifications/read-all",
  protect,
  authorize("vendor"),
  requireVendorCity,
  markAllVendorNotificationsRead
);
router.patch(
  "/notifications/:id/read",
  protect,
  authorize("vendor"),
  requireVendorCity,
  validateObjectIdParam("id"),
  markVendorNotificationRead
);

// Vendor Profile & Settings
router.get(
  "/profile",
  protect,
  authorize("vendor"),
  requireVendorCity,
  getVendorProfile
);
router.put(
  "/profile",
  protect,
  authorize("vendor"),
  requireVendorCity,
  updateVendorProfile
);
router.post(
  "/profile/logo",
  protect,
  authorize("vendor"),
  requireVendorCity,
  upload.single("image"),
  uploadVendorBusinessLogo
);
router.patch(
  "/profile/change-password",
  protect,
  authorize("vendor"),
  requireVendorCity,
  validateRequest(validateVendorChangePassword),
  changeVendorPassword
);

export default router;
