import mongoose from "mongoose";

export const DEFAULT_CMS_PAGES = [
  {
    slug: "about_us",
    title: "About Us",
    content:
      "Cartify is a multi-city marketplace delivering fresh organic vegetables, fruits, groceries, and daily essentials from trusted local vendors.",
    isPublished: true,
    sortOrder: 1,
  },
  {
    slug: "privacy_policy",
    title: "Privacy Policy",
    content:
      "We respect your privacy and protect your personal and order information. Data is used strictly to fulfill orders across your selected city.",
    isPublished: true,
    sortOrder: 2,
  },
  {
    slug: "terms_conditions",
    title: "Terms & Conditions",
    content:
      "By using the Cartify marketplace, you agree to city-specific vendor availability, pricing, and delivery terms.",
    isPublished: true,
    sortOrder: 3,
  },
  {
    slug: "refund_policy",
    title: "Refund Policy",
    content:
      "Eligible refunds for damaged or undelivered items are processed back to the original payment method within 5-7 business days.",
    isPublished: true,
    sortOrder: 4,
  },
  {
    slug: "cancellation_policy",
    title: "Cancellation Policy",
    content:
      "Orders can be cancelled prior to dispatch from the vendor hub. Once out for delivery, cancellation may not be supported.",
    isPublished: true,
    sortOrder: 5,
  },
  {
    slug: "contact_info",
    title: "Contact Information",
    content:
      "Reach out to Customer Care for assistance with orders, vendor onboarding inquiries, or city coverage.",
    contactDetails: {
      email: process.env.SUPPORT_EMAIL || "",
      phone: process.env.SUPPORT_PHONE || "",
      address: process.env.SUPPORT_ADDRESS || "",
      supportHours: "",
    },
    isPublished: true,
    sortOrder: 6,
  },
  {
    slug: "faq",
    title: "Frequently Asked Questions",
    content: "Common questions about shopping on Cartify.",
    faqItems: [
      {
        question: "How do I change my delivery city?",
        answer:
          "Select your city from the city switcher in the Customer App to see local organic products and offers.",
      },
      {
        question: "How fast is organic produce delivered?",
        answer:
          "Orders are fulfilled by verified city vendors with same-day or scheduled delivery slots.",
      },
    ],
    isPublished: true,
    sortOrder: 7,
  },
  {
    slug: "help_support",
    title: "Help & Support Content",
    content:
      "Need help with your recent order? Contact support with your Order ID for fast resolution.",
    isPublished: true,
    sortOrder: 8,
  },
];

const cmsPageSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    content: {
      type: String,
      default: "",
    },
    contactDetails: {
      email: { type: String, default: "", trim: true },
      phone: { type: String, default: "", trim: true },
      address: { type: String, default: "", trim: true },
      supportHours: { type: String, default: "", trim: true },
    },
    faqItems: {
      type: [
        new mongoose.Schema(
          {
            question: { type: String, required: true, trim: true },
            answer: { type: String, required: true, trim: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    isPublished: {
      type: Boolean,
      default: true,
    },
    sortOrder: {
      type: Number,
      default: 1,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret.__v;
        return ret;
      },
    },
  }
);

const CmsPage = mongoose.model("CmsPage", cmsPageSchema);

export const ensureDefaultCmsPages = async () => {
  const existing = await CmsPage.find().select("slug").lean();
  const existingSlugs = new Set(existing.map((p) => p.slug));
  const missing = DEFAULT_CMS_PAGES.filter((d) => !existingSlugs.has(d.slug));
  if (missing.length > 0) {
    await CmsPage.insertMany(missing, { ordered: false }).catch(() => {});
  }
  return CmsPage.find().sort({ sortOrder: 1, title: 1 }).lean();
};

export default CmsPage;
