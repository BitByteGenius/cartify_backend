import Notification from "../models/notification.model.js";

export const createVendorNotification = async ({
  vendorId,
  cityId,
  type,
  title,
  message,
  referenceId = "",
}) => {
  if (!vendorId || !cityId) return null;
  try {
    return await Notification.create({
      vendorId,
      cityId,
      type,
      title,
      message,
      referenceId: String(referenceId || ""),
    });
  } catch (err) {
    console.warn("Vendor notification insert skipped:", err.message);
    return null;
  }
};

export const notifyIfLowOrOutOfStock = async ({
  product,
  vendorId,
  cityId,
}) => {
  if (!product || !vendorId || !cityId) return;
  const stock = Number(product.Stock ?? 0);
  const threshold = Number(product.lowStockThreshold ?? 10);

  if (stock <= 0) {
    await createVendorNotification({
      vendorId,
      cityId,
      type: "out_of_stock",
      title: "Out of Stock Alert",
      message: `${product.Title} is now out of stock.`,
      referenceId: String(product._id || product.id || ""),
    });
  } else if (stock <= threshold) {
    await createVendorNotification({
      vendorId,
      cityId,
      type: "low_stock",
      title: "Low Stock Alert",
      message: `${product.Title} has only ${stock} ${product.unit || "units"} remaining.`,
      referenceId: String(product._id || product.id || ""),
    });
  }
};
