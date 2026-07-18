import express from "express";

import {
  getAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  selectAddress,
} from "../controllers/address.controller.js";

import { protect } from "../middleware/auth.middleware.js";

const router = express.Router();

// ======================================================
// ADDRESS ROUTES
// ======================================================

// Get all addresses
router.get("/", protect, getAddresses);

// Add address
router.post("/", protect, addAddress);

// Update address
router.put("/:id", protect, updateAddress);

// Delete address
router.delete("/:id", protect, deleteAddress);

// Set default address
router.patch("/:id/select", protect, selectAddress);

export default router;