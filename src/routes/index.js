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
router.use("/vendor", vendorRoutes);
router.use("/admin/auth", adminAuthRoutes);

export default router;
