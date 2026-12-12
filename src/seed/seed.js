import mongoose from "mongoose";
import { validateEnv } from "../config/env.js";
import connectDB from "../config/db.js";
import Banner from "../models/banner.model.js";
import Category from "../models/category.model.js";
import City from "../models/city.model.js";
import Product from "../models/product.model.js";
import Coupon from "../models/coupon.model.js";
import Order from "../models/order.model.js";
import Notification from "../models/notification.model.js";
import Settlement from "../models/settlement.model.js";
import User from "../models/user.model.js";

const sampleBanners = [
  {
    imageUrl:
      "https://images.unsplash.com/photo-1542838132-92c53300491e?w=1200&q=80&auto=format&fit=crop",
    targetScreen: "/store",
    active: true,
  },
  {
    imageUrl:
      "https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=1200&q=80&auto=format&fit=crop",
    targetScreen: "/all-products",
    active: true,
  },
  {
    imageUrl:
      "https://images.unsplash.com/photo-1550583724-b2692b85b150?w=1200&q=80&auto=format&fit=crop",
    targetScreen: "/search",
    active: true,
  },
  {
    imageUrl:
      "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=1200&q=80&auto=format&fit=crop",
    targetScreen: "/favourites",
    active: true,
  },
];

const sampleCategories = [
  {
    name: "Fruits & Veg",
    parentId: null,
    image:
      "https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=400&q=80&auto=format&fit=crop",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Dairy & Eggs",
    parentId: null,
    image:
      "https://images.unsplash.com/photo-1628088062854-d1870b4553da?w=400&q=80&auto=format&fit=crop",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Bakery & Bread",
    parentId: null,
    image:
      "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=400&q=80&auto=format&fit=crop",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Pantry Staples",
    parentId: null,
    image:
      "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=400&q=80&auto=format&fit=crop",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Beverages",
    parentId: null,
    image:
      "https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=400&q=80&auto=format&fit=crop",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Snacks & Nuts",
    parentId: null,
    image:
      "https://images.unsplash.com/photo-1599599810769-bcde5a160d32?w=400&q=80&auto=format&fit=crop",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Spices & Oil",
    parentId: null,
    image:
      "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=400&q=80&auto=format&fit=crop",
    isActive: true,
    isFeatured: true,
  },
  {
    name: "Household Care",
    parentId: null,
    image:
      "https://images.unsplash.com/photo-1584813470613-5b1c1cad3d69?w=400&q=80&auto=format&fit=crop",
    isActive: true,
    isFeatured: true,
  },
];

const sampleProducts = [
  {
    SKU: "GR-FRT-001",
    Title: "Organic Honeycrisp Apples (Farm Fresh)",
    Stock: 48,
    Price: 220,
    SalePrice: 179,
    Thumbnail:
      "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=800&q=80&auto=format&fit=crop",
    Images: [
      "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=800&q=80&auto=format&fit=crop",
      "https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=800&q=80&auto=format&fit=crop",
    ],
    IsFeatured: true,
    CategoryId: "cat_fruits_veg",
    Brand: {
      Id: "farmtobucket",
      Name: "FarmToBucket Fresh",
      Images:
        "https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=200&q=80&auto=format&fit=crop",
      ProductCount: 4,
      IsFeatured: true,
    },
    Description:
      "Handpicked crisp Honeycrisp apples harvested without synthetic wax or preservatives.",
    ProductType: "ProductType.variable",
    ProductAttributes: [
      { Name: "Pack Size", Values: ["500g", "1kg", "2kg"] },
    ],
    ProductVariations: [
      {
        Id: "v-app-500",
        SKU: "GR-FRT-001-500",
        Image:
          "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=800&q=80&auto=format&fit=crop",
        Description: "Fresh 500g family pack (approx 3-4 apples)",
        Price: 120,
        SalePrice: 99,
        Stock: 20,
        AttributeValues: { "Pack Size": "500g" },
      },
      {
        Id: "v-app-1k",
        SKU: "GR-FRT-001-1K",
        Image:
          "https://images.unsplash.com/photo-1567306226416-28f0efdc88ce?w=800&q=80&auto=format&fit=crop",
        Description: "Value 1kg orchard basket",
        Price: 220,
        SalePrice: 179,
        Stock: 18,
        AttributeValues: { "Pack Size": "1kg" },
      },
      {
        Id: "v-app-2k",
        SKU: "GR-FRT-001-2K",
        Image:
          "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=800&q=80&auto=format&fit=crop",
        Description: "2kg weekly saver crate",
        Price: 410,
        SalePrice: 339,
        Stock: 10,
        AttributeValues: { "Pack Size": "2kg" },
      },
    ],
  },
  {
    SKU: "GR-VEG-002",
    Title: "Hass Avocados (Ripe & Ready)",
    Stock: 35,
    Price: 240,
    SalePrice: 195,
    Thumbnail:
      "https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?w=800&q=80&auto=format&fit=crop",
    Images: [
      "https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?w=800&q=80&auto=format&fit=crop",
    ],
    IsFeatured: true,
    CategoryId: "cat_fruits_veg",
    Brand: {
      Id: "farmtobucket",
      Name: "FarmToBucket Fresh",
      Images:
        "https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=200&q=80&auto=format&fit=crop",
      ProductCount: 4,
      IsFeatured: true,
    },
    Description:
      "Creamy Hass avocados sourced fresh daily for salads, toast, and guacamole.",
    ProductType: "ProductType.single",
    ProductAttributes: [],
    ProductVariations: [],
  },
  {
    SKU: "GR-DAI-003",
    Title: "A2 Gir Cow Fresh Milk",
    Stock: 60,
    Price: 95,
    SalePrice: 85,
    Thumbnail:
      "https://images.unsplash.com/photo-1563636619-e9143da7973b?w=800&q=80&auto=format&fit=crop",
    Images: [
      "https://images.unsplash.com/photo-1563636619-e9143da7973b?w=800&q=80&auto=format&fit=crop",
    ],
    IsFeatured: true,
    CategoryId: "cat_dairy_eggs",
    Brand: {
      Id: "amulgold",
      Name: "Amul Gold",
      Images:
        "https://images.unsplash.com/photo-1628088062854-d1870b4553da?w=200&q=80&auto=format&fit=crop",
      ProductCount: 3,
      IsFeatured: true,
    },
    Description:
      "Farm-chilled A2 whole cow milk delivered in recyclable glass bottles.",
    ProductType: "ProductType.variable",
    ProductAttributes: [
      { Name: "Volume", Values: ["500ml", "1L"] },
    ],
    ProductVariations: [
      {
        Id: "v-milk-500",
        SKU: "GR-DAI-003-500",
        Image:
          "https://images.unsplash.com/photo-1563636619-e9143da7973b?w=800&q=80&auto=format&fit=crop",
        Description: "500ml morning fresh bottle",
        Price: 52,
        SalePrice: 46,
        Stock: 30,
        AttributeValues: { Volume: "500ml" },
      },
      {
        Id: "v-milk-1l",
        SKU: "GR-DAI-003-1L",
        Image:
          "https://images.unsplash.com/photo-1563636619-e9143da7973b?w=800&q=80&auto=format&fit=crop",
        Description: "1 Litre family glass bottle",
        Price: 95,
        SalePrice: 85,
        Stock: 30,
        AttributeValues: { Volume: "1L" },
      },
    ],
  },
  {
    SKU: "GR-BAK-004",
    Title: "Artisan Sourdough Country Loaf",
    Stock: 24,
    Price: 165,
    SalePrice: 140,
    Thumbnail:
      "https://images.unsplash.com/photo-1586444248902-2f64eddc13df?w=800&q=80&auto=format&fit=crop",
    Images: [
      "https://images.unsplash.com/photo-1586444248902-2f64eddc13df?w=800&q=80&auto=format&fit=crop",
    ],
    IsFeatured: true,
    CategoryId: "cat_bakery",
    Brand: {
      Id: "bakerstreet",
      Name: "Baker Street",
      Images:
        "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=200&q=80&auto=format&fit=crop",
      ProductCount: 2,
      IsFeatured: true,
    },
    Description:
      "Slow-fermented 24-hour stone-baked sourdough with golden crust and airy crumb.",
    ProductType: "ProductType.single",
    ProductAttributes: [],
    ProductVariations: [],
  },
  {
    SKU: "GR-PAN-005",
    Title: "Aged Himalayan Basmati Rice",
    Stock: 50,
    Price: 210,
    SalePrice: 175,
    Thumbnail:
      "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=800&q=80&auto=format&fit=crop",
    Images: [
      "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=800&q=80&auto=format&fit=crop",
    ],
    IsFeatured: true,
    CategoryId: "cat_pantry",
    Brand: {
      Id: "organicharvest",
      Name: "Organic Harvest",
      Images:
        "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=200&q=80&auto=format&fit=crop",
      ProductCount: 3,
      IsFeatured: true,
    },
    Description:
      "Extra-long aromatic basmati grains naturally aged 18 months for fluffy biryani.",
    ProductType: "ProductType.variable",
    ProductAttributes: [
      { Name: "Weight", Values: ["1kg", "5kg"] },
    ],
    ProductVariations: [
      {
        Id: "v-rice-1k",
        SKU: "GR-PAN-005-1K",
        Image:
          "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=800&q=80&auto=format&fit=crop",
        Description: "1kg resealable pantry pouch",
        Price: 210,
        SalePrice: 175,
        Stock: 25,
        AttributeValues: { Weight: "1kg" },
      },
      {
        Id: "v-rice-5k",
        SKU: "GR-PAN-005-5K",
        Image:
          "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=800&q=80&auto=format&fit=crop",
        Description: "5kg family economy bag",
        Price: 920,
        SalePrice: 780,
        Stock: 25,
        AttributeValues: { Weight: "5kg" },
      },
    ],
  },
  {
    SKU: "GR-BEV-006",
    Title: "Single-Origin Arabica Coffee Beans",
    Stock: 30,
    Price: 480,
    SalePrice: 399,
    Thumbnail:
      "https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=800&q=80&auto=format&fit=crop",
    Images: [
      "https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=800&q=80&auto=format&fit=crop",
    ],
    IsFeatured: true,
    CategoryId: "cat_beverages",
    Brand: {
      Id: "himalayanroast",
      Name: "Himalayan Roast",
      Images:
        "https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=200&q=80&auto=format&fit=crop",
      ProductCount: 2,
      IsFeatured: true,
    },
    Description:
      "Medium-dark Chikmagalur Arabica roasted in small batches with cocoa notes.",
    ProductType: "ProductType.single",
    ProductAttributes: [],
    ProductVariations: [],
  },
];

const sampleCoupons = [
  {
    code: "FRESH10",
    discountAmount: 50,
    minAmount: 299,
    isActive: true,
    expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  },
  {
    code: "GROCERY50",
    discountAmount: 75,
    minAmount: 499,
    isActive: true,
    expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  },
  {
    code: "CARTIFY100",
    discountAmount: 100,
    minAmount: 799,
    isActive: true,
    expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  },
  {
    code: "WELCOME150",
    discountAmount: 150,
    minAmount: 1200,
    isActive: true,
    expiryDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
  },
];

const sampleCities = [
  { name: "Mumbai", state: "Maharashtra", country: "India", code: "MUM", isActive: true },
  { name: "Bengaluru", state: "Karnataka", country: "India", code: "BLR", isActive: true },
  { name: "Delhi", state: "Delhi", country: "India", code: "DEL", isActive: true },
];

const seedDatabase = async () => {
  validateEnv();
  await connectDB();

  // Drop legacy single-vendor unique indexes so multiple vendors can share a city
  for (const [model, indexName] of [
    [User, "assignedCity_1"],
    [City, "vendorId_1"],
  ]) {
    try {
      await model.collection.dropIndex(indexName);
      console.log(`Dropped legacy unique index ${indexName}`);
    } catch {
      // Index may not exist
    }
  }

  const forceReseed = process.argv.includes("--force");
  if (forceReseed) {
    await Promise.all([
      Banner.deleteMany({}),
      Category.deleteMany({}),
      Product.deleteMany({}),
    ]);
  }

  if ((await Banner.countDocuments()) === 0) {
    await Banner.insertMany(sampleBanners);
    console.log("Seeded grocery banners");
  }
  if ((await Category.countDocuments()) === 0) {
    await Category.insertMany(sampleCategories);
    console.log("Seeded grocery categories");
  }
  const allCats = await Category.find().lean();
  const catByName = new Map(allCats.map((c) => [c.name, String(c._id)]));
  const slugToCategoryId = {
    cat_fruits_veg: catByName.get("Fruits & Veg") || "cat_fruits_veg",
    cat_dairy_eggs: catByName.get("Dairy & Eggs") || "cat_dairy_eggs",
    cat_bakery: catByName.get("Bakery & Bread") || "cat_bakery",
    cat_pantry: catByName.get("Pantry Staples") || "cat_pantry",
    cat_beverages: catByName.get("Beverages") || "cat_beverages",
  };
  if ((await Product.countDocuments()) === 0) {
    const resolvedProducts = sampleProducts.map((p) => ({
      ...p,
      CategoryId: slugToCategoryId[p.CategoryId] || p.CategoryId,
    }));
    await Product.insertMany(resolvedProducts);
    console.log("Seeded grocery products");
  }
  for (const coupon of sampleCoupons) {
    await Coupon.updateOne(
      { code: coupon.code },
      { $setOnInsert: coupon },
      { upsert: true }
    );
  }
  console.log("Seeded grocery coupons");

  for (const city of sampleCities) {
    await City.updateOne(
      { name: city.name },
      { $setOnInsert: city },
      { upsert: true }
    );
  }
  console.log("Seeded marketplace cities");

  let superAdmin = await User.findOne({ role: "admin" });
  if (!superAdmin) {
    superAdmin = await User.create({
      firstName: "Platform",
      lastName: "Admin",
      username: "super_admin",
      email: "admin@cartify.com",
      password: "Admin@123",
      phoneNumber: "9800000001",
      role: "admin",
      isActive: true,
      isEmailVerified: true,
      adminProfile: {
        adminRole: "super_admin",
        permissions: ["*"],
        assignedCityIds: [],
        twoFactorEnabled: false,
      },
    });
    console.log("Seeded Super Admin (admin@cartify.com / Admin@123)");
  }

  let demoVendor = await User.findOne({ role: "vendor" });
  const mumbai = await City.findOne({ name: "Mumbai" });
  if (mumbai && mumbai.vendorId) {
    mumbai.vendorId = null;
    await mumbai.save();
  }
  if (!demoVendor && mumbai) {
    demoVendor = await User.create({
      firstName: "Aarav",
      lastName: "Sharma",
      username: "vendor_mumbai",
      email: "vendor@cartify.com",
      password: "Vendor@123",
      phoneNumber: "9876543210",
      role: "vendor",
      isActive: true,
      isEmailVerified: true,
      assignedCity: mumbai._id,
      vendorProfile: {
        businessName: "FarmToBucket Mumbai Hub",
        businessAddress: "Plot 14, APMC Market, Vashi, Navi Mumbai",
        accountStatus: "active",
        commissionRate: 10,
      },
    });
    console.log("Seeded demo Mumbai vendor (vendor@cartify.com / Vendor@123)");
  }

  if (demoVendor && demoVendor.assignedCity) {
    await Product.updateMany(
      { vendorId: null },
      { $set: { vendorId: demoVendor._id, cityId: demoVendor.assignedCity } }
    );

    const vendorOrderCount = await Order.countDocuments({
      vendorId: demoVendor._id,
    });
    if (vendorOrderCount === 0) {
      let customer = await User.findOne({ role: "user" });
      if (!customer) {
        customer = await User.create({
          firstName: "Priya",
          lastName: "Patel",
          username: "priya_mumbai",
          email: "customer@cartify.com",
          password: "Customer@123",
          phoneNumber: "9820012345",
          role: "user",
          isActive: true,
          isEmailVerified: true,
        });
      }

      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      await Order.insertMany([
        {
          userId: customer._id,
          vendorId: demoVendor._id,
          cityId: demoVendor.assignedCity,
          status: "delivered",
          totalAmount: 1450,
          paymentMethod: "UPI",
          paymentStatus: "paid",
          settlementStatus: "pending",
          orderDate: new Date(now - 2 * dayMs),
          deliveryDate: new Date(now - 1 * dayMs),
          items: { cartId: "seed-1", items: [] },
        },
        {
          userId: customer._id,
          vendorId: demoVendor._id,
          cityId: demoVendor.assignedCity,
          status: "processing",
          totalAmount: 680,
          paymentMethod: "Card",
          paymentStatus: "paid",
          settlementStatus: "pending",
          orderDate: new Date(now),
          items: { cartId: "seed-2", items: [] },
        },
        {
          userId: customer._id,
          vendorId: demoVendor._id,
          cityId: demoVendor.assignedCity,
          status: "new",
          totalAmount: 520,
          paymentMethod: "Cash on Delivery",
          paymentStatus: "pending",
          settlementStatus: "pending",
          orderDate: new Date(now),
          items: { cartId: "seed-3", items: [] },
        },
      ]);
      console.log("Seeded demo vendor orders");
    }

    const settlementCount = await Settlement.countDocuments({
      vendorId: demoVendor._id,
    });
    if (settlementCount === 0) {
      await Settlement.create({
        settlementNumber: "SET-2026-0001",
        vendorId: demoVendor._id,
        cityId: demoVendor.assignedCity,
        amount: 2450,
        status: "paid",
        paymentMethod: "NEFT Bank Transfer",
        referenceId: "UTR9843120987",
        settlementDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        notes: "Weekly automated payout",
      });
      console.log("Seeded demo vendor settlement");
    }

    const notificationCount = await Notification.countDocuments({
      vendorId: demoVendor._id,
    });
    if (notificationCount === 0) {
      await Notification.insertMany([
        {
          vendorId: demoVendor._id,
          cityId: demoVendor.assignedCity,
          type: "new_order",
          title: "New Order Received",
          message: "A customer placed an order for ₹520 in Mumbai.",
          isRead: false,
        },
        {
          vendorId: demoVendor._id,
          cityId: demoVendor.assignedCity,
          type: "settlement_update",
          title: "Settlement Paid",
          message: "Settlement SET-2026-0001 for ₹2,450 was transferred via NEFT.",
          isRead: true,
        },
        {
          vendorId: demoVendor._id,
          cityId: demoVendor.assignedCity,
          type: "admin_announcement",
          title: "Welcome to Cartify Vendor",
          message: "Your Mumbai hub is active. Keep stock thresholds updated to avoid overselling.",
          isRead: false,
        },
      ]);
      console.log("Seeded demo vendor notifications");
    }
  }

  await mongoose.connection.close();
  console.log("Database seeding complete.");
};

seedDatabase().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
