import mongoose from "mongoose";
import { validateEnv } from "../config/env.js";
import connectDB from "../config/db.js";
import Banner from "../models/banner.model.js";
import Category from "../models/category.model.js";
import Product from "../models/product.model.js";
import Coupon from "../models/coupon.model.js";

const sampleBanners = [
  {
    imageUrl: "https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=1200",
    targetScreen: "/store",
    active: true,
  },
  {
    imageUrl: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=1200",
    targetScreen: "/all-products",
    active: true,
  },
  {
    imageUrl: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=1200",
    targetScreen: "/favourites",
    active: true,
  },
];

const sampleCategories = [
  {
    name: "Sports",
    parentId: null,
    image: "assets/icons/categories/icons8-bowling-64.png",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Shoes",
    parentId: null,
    image: "assets/icons/categories/icons8-shoes-64.png",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Clothes",
    parentId: null,
    image: "assets/icons/categories/icons8-tailors-dummy-64.png",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Electronics",
    parentId: null,
    image: "assets/icons/categories/icons8-smartphone-64.png",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Furniture",
    parentId: null,
    image: "assets/icons/categories/icons8-dining-chair-64.png",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Cosmetics",
    parentId: null,
    image: "assets/icons/categories/icons8-cosmetics-64.png",
    isActive: true,
    isFeatured: true,
  },
];

const sampleProducts = [
  {
    SKU: "NK-AIR-001",
    Title: "Nike Air Jordan Red & Black",
    Stock: 25,
    Price: 4999,
    SalePrice: 3999,
    Thumbnail: "assets/images/products/NikeAirJOrdonBlackRed.png",
    Images: [
      "assets/images/products/NikeAirJOrdonBlackRed.png",
      "assets/images/products/NikeAirJOrdonOrange.png",
      "assets/images/products/NikeAirJOrdonWhiteRed.png",
    ],
    IsFeatured: true,
    CategoryId: "shoes",
    Brand: {
      Id: "nike",
      Name: "Nike",
      Images: "assets/icons/categories/icons8-shoes-64.png",
      ProductCount: 120,
      IsFeatured: true,
    },
    Description:
      "Classic high-top basketball shoes engineered with responsive cushioning and durable rubber traction.",
    ProductType: "ProductType.variable",
    ProductAttributes: [
      { Name: "Color", Values: ["red", "orange", "white"] },
      { Name: "Size", Values: ["EU 40", "EU 42", "EU 44"] },
    ],
    ProductVariations: [
      {
        Id: "v1",
        SKU: "NK-RED-40",
        Image: "assets/images/products/NikeAirJOrdonBlackRed.png",
        Description: "Red / Black colorway in EU 40",
        Price: 4999,
        SalePrice: 3999,
        Stock: 10,
        AttributeValues: { Color: "red", Size: "EU 40" },
      },
      {
        Id: "v2",
        SKU: "NK-ORG-42",
        Image: "assets/images/products/NikeAirJOrdonOrange.png",
        Description: "Orange colorway in EU 42",
        Price: 5299,
        SalePrice: 4299,
        Stock: 8,
        AttributeValues: { Color: "orange", Size: "EU 42" },
      },
      {
        Id: "v3",
        SKU: "NK-WHT-44",
        Image: "assets/images/products/NikeAirJOrdonWhiteRed.png",
        Description: "White / Red colorway in EU 44",
        Price: 5499,
        SalePrice: 0,
        Stock: 7,
        AttributeValues: { Color: "white", Size: "EU 44" },
      },
    ],
  },
  {
    SKU: "LJ-BLK-002",
    Title: "Classic Leather Jacket",
    Stock: 15,
    Price: 3499,
    SalePrice: 2799,
    Thumbnail: "assets/images/products/leather_jacket_1.png",
    Images: [
      "assets/images/products/leather_jacket_1.png",
      "assets/images/products/leather_jacket_2.png",
    ],
    IsFeatured: true,
    CategoryId: "clothes",
    Brand: {
      Id: "zara",
      Name: "Zara",
      Images: "assets/icons/categories/icons8-tailors-dummy-64.png",
      ProductCount: 45,
      IsFeatured: true,
    },
    Description: "Tailored faux-leather jacket with soft inner lining.",
    ProductType: "ProductType.single",
    ProductAttributes: [],
    ProductVariations: [],
  },
  {
    SKU: "SM-S9-003",
    Title: "Samsung Galaxy S9",
    Stock: 12,
    Price: 29999,
    SalePrice: 24999,
    Thumbnail: "assets/images/products/samsung_s9_mobile.png",
    Images: [
      "assets/images/products/samsung_s9_mobile.png",
      "assets/images/products/samsung_s9_mobile_back.png",
    ],
    IsFeatured: true,
    CategoryId: "electronics",
    Brand: {
      Id: "samsung",
      Name: "Samsung",
      Images: "assets/icons/categories/icons8-smartphone-64.png",
      ProductCount: 30,
      IsFeatured: true,
    },
    Description: "Flagship AMOLED smartphone with dual-aperture camera.",
    ProductType: "ProductType.single",
    ProductAttributes: [],
    ProductVariations: [],
  },
  {
    SKU: "TS-BLU-004",
    Title: "Cotton Collar T-Shirt",
    Stock: 40,
    Price: 999,
    SalePrice: 749,
    Thumbnail: "assets/images/products/tshirt_blue_collar.png",
    Images: [
      "assets/images/products/tshirt_blue_collar.png",
      "assets/images/products/tshirt_green_collar.png",
      "assets/images/products/tshirt_red_collar.png",
    ],
    IsFeatured: true,
    CategoryId: "clothes",
    Brand: {
      Id: "nike",
      Name: "Nike",
      Images: "assets/icons/categories/icons8-tailors-dummy-64.png",
      ProductCount: 120,
      IsFeatured: true,
    },
    Description: "Breathable everyday cotton polo T-shirt.",
    ProductType: "ProductType.single",
    ProductAttributes: [],
    ProductVariations: [],
  },
];

const sampleCoupons = [
  {
    code: "CARTIFY10",
    discountAmount: 100,
    minAmount: 500,
    isActive: true,
    expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  },
  {
    code: "SAVE250",
    discountAmount: 250,
    minAmount: 1500,
    isActive: true,
    expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  },
];

const seedDatabase = async () => {
  validateEnv();
  await connectDB();

  if ((await Banner.countDocuments()) === 0) {
    await Banner.insertMany(sampleBanners);
    console.log("Seeded banners");
  }
  if ((await Category.countDocuments()) === 0) {
    await Category.insertMany(sampleCategories);
    console.log("Seeded categories");
  }
  if ((await Product.countDocuments()) === 0) {
    await Product.insertMany(sampleProducts);
    console.log("Seeded products");
  }
  for (const coupon of sampleCoupons) {
    await Coupon.updateOne(
      { code: coupon.code },
      { $setOnInsert: coupon },
      { upsert: true }
    );
  }
  console.log("Seeded coupons");

  await mongoose.connection.close();
  console.log("Database seeding complete.");
};

seedDatabase().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
