import express from "express";
import { getPublicCities } from "../controllers/adminCity.controller.js";

const router = express.Router();

router.get("/", getPublicCities);

export default router;
