import express from "express";
import {
  getPublicCmsPageBySlug,
  getPublicCmsPages,
} from "../controllers/adminCms.controller.js";

const router = express.Router();

router.get("/", getPublicCmsPages);
router.get("/:slug", getPublicCmsPageBySlug);

export default router;
