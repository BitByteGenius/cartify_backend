import express from "express";
import authRoutes from "./auth.routes.js";
import userRoutes from "./user.routes.js";
import addressRoutes from "./address.routes.js";
import bannerRoutes from "./banner.routes.js";
import categoryRoutes from "./category.routes.js";
import productRoutes from "./product.routes.js";
import couponRoutes from "./coupon.routes.js";
import orderRoutes from "./order.routes.js";
import vendorRoutes from "./vendor.routes.js";
import adminAuthRoutes from "./adminAuth.routes.js";
import adminDashboardRoutes from "./adminDashboard.routes.js";
import adminCityRoutes from "./adminCity.routes.js";
import adminVendorRoutes from "./adminVendor.routes.js";
import adminProductRoutes from "./adminProduct.routes.js";
import adminCategoryRoutes from "./adminCategory.routes.js";
import adminBannerRoutes from "./adminBanner.routes.js";
import adminCouponRoutes from "./adminCoupon.routes.js";
import adminCustomerRoutes from "./adminCustomer.routes.js";
import adminFinanceRoutes from "./adminFinance.routes.js";
import adminRiderRoutes from "./adminRider.routes.js";
import adminNotificationRoutes from "./adminNotification.routes.js";
import adminCmsRoutes from "./adminCms.routes.js";
import adminReportRoutes from "./adminReport.routes.js";
import adminSettingsRoutes from "./adminSettings.routes.js";
import adminUsersRoutes from "./adminUsers.routes.js";
import adminAuditLogRoutes from "./adminAuditLog.routes.js";
import cmsRoutes from "./cms.routes.js";
import { getPublicSettings } from "../controllers/adminSettings.controller.js";
import cityRoutes from "./city.routes.js";
import { getBrands } from "../controllers/product.controller.js";

const router = express.Router();

router.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Cartify API is healthy",
    timestamp: new Date().toISOString(),
  });
});

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/users/address", addressRoutes);
router.use("/banners", bannerRoutes);
router.use("/categories", categoryRoutes);
router.use("/products", productRoutes);
router.get("/brands", getBrands);
router.use("/coupons", couponRoutes);
router.use("/orders", orderRoutes);
router.use("/cities", cityRoutes);
router.use("/cms", cmsRoutes);
router.get("/settings/public", getPublicSettings);
router.use("/vendor", vendorRoutes);
router.use("/admin/auth", adminAuthRoutes);
router.use("/admin/dashboard", adminDashboardRoutes);
router.use("/admin/cities", adminCityRoutes);
router.use("/admin/vendors", adminVendorRoutes);
router.use("/admin/products", adminProductRoutes);
router.use("/admin/categories", adminCategoryRoutes);
router.use("/admin/banners", adminBannerRoutes);
router.use("/admin/coupons", adminCouponRoutes);
router.use("/admin/customers", adminCustomerRoutes);
router.use("/admin/finance", adminFinanceRoutes);
router.use("/admin/riders", adminRiderRoutes);
router.use("/admin/notifications", adminNotificationRoutes);
router.use("/admin/cms", adminCmsRoutes);
router.use("/admin/reports", adminReportRoutes);
router.use("/admin/settings", adminSettingsRoutes);
router.use("/admin/users", adminUsersRoutes);
router.use("/admin/audit-logs", adminAuditLogRoutes);

export default router;
