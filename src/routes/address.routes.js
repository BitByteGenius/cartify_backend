import express from "express";
import {
  getAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  selectAddress,
} from "../controllers/address.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import {
  validateObjectIdParam,
  validateRequest,
} from "../validations/validate.js";
import {
  validateCreateAddress,
  validateUpdateAddress,
} from "../validations/address.validation.js";

const router = express.Router();

router.use(protect);

router.get("/", getAddresses);
router.post("/", validateRequest(validateCreateAddress), addAddress);
router.put(
  "/:id",
  validateObjectIdParam("id"),
  validateRequest(validateUpdateAddress),
  updateAddress
);
router.delete("/:id", validateObjectIdParam("id"), deleteAddress);
router.patch("/:id/select", validateObjectIdParam("id"), selectAddress);

export default router;
