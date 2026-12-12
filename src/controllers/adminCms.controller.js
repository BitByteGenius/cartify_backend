import CmsPage, { ensureDefaultCmsPages } from "../models/cmsPage.model.js";
import { HTTP_STATUS } from "../constants/httpStatus.js";
import ApiError from "../utils/apiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { recordAuditLog } from "../services/audit.service.js";

// Public GET /api/cms
export const getPublicCmsPages = asyncHandler(async (_req, res) => {
  await ensureDefaultCmsPages();
  const pages = await CmsPage.find({ isPublished: true })
    .sort({ sortOrder: 1, title: 1 })
    .lean();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "CMS content fetched successfully.",
    data: pages.map((p) => ({
      slug: p.slug,
      title: p.title,
      content: p.content,
      contactDetails: p.contactDetails || null,
      faqItems: p.faqItems || [],
      updatedAt: p.updatedAt,
    })),
  });
});

// Public GET /api/cms/:slug
export const getPublicCmsPageBySlug = asyncHandler(async (req, res) => {
  await ensureDefaultCmsPages();
  const page = await CmsPage.findOne({
    slug: String(req.params.slug || "").trim().toLowerCase(),
    isPublished: true,
  }).lean();

  if (!page) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "CMS page not found.");
  }

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "CMS page fetched successfully.",
    data: {
      slug: page.slug,
      title: page.title,
      content: page.content,
      contactDetails: page.contactDetails || null,
      faqItems: page.faqItems || [],
      updatedAt: page.updatedAt,
    },
  });
});

// Admin GET /api/admin/cms
export const getAdminCmsPages = asyncHandler(async (_req, res) => {
  const pages = await ensureDefaultCmsPages();

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "Admin CMS pages fetched successfully.",
    data: pages.map((p) => ({
      id: String(p._id),
      slug: p.slug,
      title: p.title,
      content: p.content || "",
      contactDetails: p.contactDetails || {
        email: "",
        phone: "",
        address: "",
        supportHours: "",
      },
      faqItems: Array.isArray(p.faqItems) ? p.faqItems : [],
      isPublished: Boolean(p.isPublished),
      sortOrder: Number(p.sortOrder ?? 1),
      updatedAt: p.updatedAt,
    })),
  });
});

// Admin PUT /api/admin/cms/:slug
export const updateAdminCmsPage = asyncHandler(async (req, res) => {
  await ensureDefaultCmsPages();
  const slug = String(req.params.slug || "").trim().toLowerCase();
  const page = await CmsPage.findOne({ slug });
  if (!page) {
    throw new ApiError(HTTP_STATUS.NOT_FOUND, "CMS page not found.");
  }

  const previousValue = {
    title: page.title,
    isPublished: page.isPublished,
    contentLength: String(page.content || "").length,
  };

  if (req.body.title !== undefined) {
    const t = String(req.body.title).trim();
    if (!t) throw new ApiError(HTTP_STATUS.BAD_REQUEST, "Title cannot be empty.");
    page.title = t;
  }
  if (req.body.content !== undefined) {
    page.content = String(req.body.content);
  }
  if (req.body.isPublished !== undefined) {
    page.isPublished = Boolean(req.body.isPublished);
  }
  if (req.body.contactDetails && typeof req.body.contactDetails === "object") {
    page.contactDetails = {
      email: String(req.body.contactDetails.email || "").trim(),
      phone: String(req.body.contactDetails.phone || "").trim(),
      address: String(req.body.contactDetails.address || "").trim(),
      supportHours: String(req.body.contactDetails.supportHours || "").trim(),
    };
  }
  if (Array.isArray(req.body.faqItems)) {
    page.faqItems = req.body.faqItems
      .filter((item) => item && item.question && item.answer)
      .map((item) => ({
        question: String(item.question).trim(),
        answer: String(item.answer).trim(),
      }));
  }

  page.updatedBy = req.user._id;
  await page.save();

  await recordAuditLog({
    adminId: req.user._id,
    action: "CMS_PAGE_UPDATED",
    entityType: "cms",
    entityId: String(page._id),
    previousValue,
    updatedValue: {
      slug: page.slug,
      title: page.title,
      isPublished: page.isPublished,
      contentLength: String(page.content || "").length,
    },
    req,
  });

  return sendSuccess(res, {
    statusCode: HTTP_STATUS.OK,
    message: "CMS page updated successfully.",
    data: {
      id: String(page._id),
      slug: page.slug,
      title: page.title,
      content: page.content,
      contactDetails: page.contactDetails,
      faqItems: page.faqItems,
      isPublished: page.isPublished,
      sortOrder: page.sortOrder,
      updatedAt: page.updatedAt,
    },
  });
});
