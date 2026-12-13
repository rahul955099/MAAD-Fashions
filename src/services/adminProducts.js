import { api } from "./api.js";
import { authService } from "./auth.js";
import { buildPageQuery, parsePageResponse } from "./pagination.js";
import { isAllowedMediaUrl } from "./mediaUrl.js";
import { normalizeSizeList } from "./productSizes.js";

const PRODUCT_CATEGORIES = ["Dresses", "Sarees", "Kids Wear", "Customised"];
const SUBCATEGORIES_BY_CATEGORY = {
  "Kids Wear": ["Dresses", "Party Wear", "Festive", "Casual"],
  Customised: [
    "Frock",
    "Croptop",
    "Party Wear",
    "Blouse",
    "Fabric",
    "Kids",
    "Cord Set",
  ],
};


function positiveId(id, resourceName) {
  const parsedId = Number(id);
  if (!Number.isSafeInteger(parsedId) || parsedId <= 0) {
    throw new TypeError(`${resourceName} id must be a positive integer.`);
  }
  return parsedId;
}

function validateProductResponse(product) {
  if (
    !product ||
    typeof product !== "object" ||
    !Number.isSafeInteger(product.id) ||
    product.id <= 0
  ) {
    throw new TypeError("The product endpoint returned an invalid product.");
  }
  return product;
}

function validateStandaloneVideoResponse(video) {
  if (
    !video ||
    typeof video !== "object" ||
    !Number.isSafeInteger(video.id) ||
    video.id <= 0 ||
    (video.title != null && typeof video.title !== "string") ||
    typeof video.url !== "string" ||
    !video.url
  ) {
    throw new TypeError("The standalone video endpoint returned an invalid video.");
  }
  return video;
}

function validateUploadResponse(result, mediaName) {
  if (
    !result ||
    typeof result !== "object" ||
    result.success !== true ||
    !isAllowedMediaUrl(result.url) ||
    (result.publicId != null && typeof result.publicId !== "string")
  ) {
    throw new TypeError(`The ${mediaName} upload returned an invalid response.`);
  }
  return result;
}

function validateDeleteResponse(result, resourceName) {
  if (!result || typeof result !== "object" || result.success !== true) {
    throw new TypeError(`The ${resourceName} deletion was not confirmed.`);
  }
  return result;
}

export function buildProductPayload(
  form,
  { includeProductVideo = true, includeStock = true } = {},
) {
  const name = typeof form?.name === "string" ? form.name.trim() : "";
  if (!name || name.length > 120) {
    throw new Error("Product name is required and must be valid.");
  }

  // Optional Telugu name (Telugu script, U+0C00-U+0C7F). Empty clears it.
  const teluguName =
    typeof form.teluguName === "string" ? form.teluguName.trim() : "";
  if (teluguName && (teluguName.length > 120 || !/[ఀ-౿]/.test(teluguName))) {
    throw new Error("Telugu name must be written in Telugu script (up to 120 characters).");
  }

  const category =
    typeof form.category === "string" ? form.category.trim() : "";
  if (!PRODUCT_CATEGORIES.includes(category)) {
    throw new Error("Please select a valid product category.");
  }

  const allowedSubcategories = SUBCATEGORIES_BY_CATEGORY[category];
  const subCategory =
    typeof form.subCategory === "string" ? form.subCategory.trim() : "";
  if (allowedSubcategories && !allowedSubcategories.includes(subCategory)) {
    throw new Error("Please select a valid product subcategory.");
  }

  const price = Number(form.price);
  if (
    !Number.isFinite(price) ||
    price < 0 ||
    price > 99999999.99 ||
    Number(price.toFixed(2)) !== price
  ) {
    throw new Error("Please enter a valid price with up to two decimals.");
  }

  // Optional discount price; empty clears it. It must be below the price.
  const rawSale = form.salePrice;
  let salePrice = null;
  if (rawSale !== undefined && rawSale !== null && String(rawSale).trim() !== "") {
    salePrice = Number(rawSale);
    if (
      !Number.isFinite(salePrice) ||
      salePrice < 0 ||
      Number(salePrice.toFixed(2)) !== salePrice
    ) {
      throw new Error("Please enter a valid discount price with up to two decimals.");
    }
    if (salePrice >= price) {
      throw new Error("The discount price must be lower than the price.");
    }
  }

  // Optional SKU, stored upper-case; empty clears it.
  const sku = typeof form.sku === "string" ? form.sku.trim().toUpperCase() : "";
  if (sku && !/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(sku)) {
    throw new Error("SKU may contain letters, numbers and . _ - only (up to 64).");
  }

  // Opening stock is set when a product is created. Later changes go through
  // Inventory (POST /admin/inventory/:id/adjustments) so every change has a
  // reason and a history row; editing a product never sends stock.
  const stock = includeStock ? Number(form.stock) : undefined;
  if (
    includeStock &&
    (!Number.isSafeInteger(stock) || stock < 0 || stock > 2147483647)
  ) {
    throw new Error("Please enter a valid stock quantity.");
  }

  if (form.description != null && typeof form.description !== "string") {
    throw new Error("Please enter a valid product description.");
  }
  const description = form.description?.trim() || "";
  if (description.length > 5000) {
    throw new Error("Product description is too long.");
  }

  if (form.status !== "Active" && form.status !== "Draft") {
    throw new Error("Please select a valid product status.");
  }

  const formImages = Array.isArray(form.images) ? form.images : [];
  if (formImages.length < 1 || formImages.length > 12) {
    throw new Error("Upload between 1 and 12 product images.");
  }

  const images = formImages.map((image) => {
    const url = typeof image?.url === "string" ? image.url.trim() : "";
    if (!isAllowedMediaUrl(url)) {
      throw new Error("Each product image must have a valid HTTPS URL.");
    }

    const publicId =
      typeof image.publicId === "string" ? image.publicId.trim() : "";
    if (publicId.length > 255) {
      throw new Error("Product image metadata is too long.");
    }

    return {
      url,
      ...(publicId ? { publicId } : {}),
    };
  });

  // Sizes the product is offered in; an empty list means no size choice.
  // Left out when the form has no sizes field, so an edit keeps them.
  const sizes = form.sizes === undefined ? undefined : normalizeSizeList(form.sizes);

  const payload = {
    name,
    teluguName: teluguName || null,
    description: description || null,
    price,
    salePrice,
    sku: sku || null,
    category,
    ...(allowedSubcategories ? { subCategory } : {}),
    ...(includeStock ? { stock } : {}),
    ...(sizes !== undefined ? { sizes } : {}),
    images,
    status: form.status,
  };

  if (includeProductVideo) {
    const video = typeof form.video === "string" ? form.video.trim() : "";
    const videoTitle =
      typeof form.videoTitle === "string" ? form.videoTitle.trim() : "";

    if (video) {
      if (!isAllowedMediaUrl(video)) {
        throw new Error("Product video must have a valid HTTPS URL.");
      }
      if (videoTitle.length > 150) {
        throw new Error("Product video title is too long.");
      }

      payload.video = video;
      if (videoTitle) {
        payload.videoTitle = videoTitle;
      }
    }
  }

  return payload;
}

export function createAdminProductsService({
  apiClient = api,
  authentication = authService,
} = {}) {
  const pendingMutations = new Map();

  function runMutationOnce(key, operation) {
    const pending = pendingMutations.get(key);
    if (pending) {
      return pending;
    }

    const request = Promise.resolve().then(operation);
    const trackedRequest = request.finally(() => {
      if (pendingMutations.get(key) === trackedRequest) {
        pendingMutations.delete(key);
      }
    });

    pendingMutations.set(key, trackedRequest);
    return trackedRequest;
  }

  async function getRequestOptions() {
    const session = await authentication.restoreSession("admin");

    if (
      session.status !== "authenticated" ||
      !authentication.isAuthenticated("admin")
    ) {
      throw new Error(
        session.status === "unavailable"
          ? "Admin session could not be verified. Check your connection and retry."
          : "An active administrator session is required.",
      );
    }

    const token = authentication.getToken("admin");
    if (!token) {
      throw new Error("An active administrator session is required.");
    }

    return { auth: { context: "admin", token } };
  }

  async function listProducts() {
    const result = await apiClient.get(
      "/products/admin",
      await getRequestOptions(),
    );

    if (!Array.isArray(result)) {
      throw new TypeError("The admin products endpoint did not return a list.");
    }
    return result.map(validateProductResponse);
  }

  async function listProductsPage({ page, limit, search, category } = {}) {
    const query = buildPageQuery({ page, limit, search, category });
    const result = await apiClient.get(
      `/products/admin${query}`,
      await getRequestOptions(),
    );
    return parsePageResponse(result, "Admin products", (items) =>
      items.map(validateProductResponse),
    );
  }

  async function listStandaloneVideos() {
    const result = await apiClient.get(
      "/products/standalone-videos",
      await getRequestOptions(),
    );

    if (!Array.isArray(result)) {
      throw new TypeError("The standalone videos endpoint did not return a list.");
    }
    return result.map(validateStandaloneVideoResponse);
  }

  async function createProduct(form) {
    const payload = buildProductPayload(form);
    return runMutationOnce(`create:${JSON.stringify(payload)}`, async () => {
      const result = await apiClient.post(
        "/products",
        payload,
        await getRequestOptions(),
      );
      return validateProductResponse(result);
    });
  }

  async function updateProduct(id, form, { includeProductVideo = false } = {}) {
    const productId = positiveId(id, "Product");
    const payload = buildProductPayload(form, {
      includeProductVideo,
      includeStock: false,
    });
    return runMutationOnce(
      `update:${productId}:${JSON.stringify(payload)}`,
      async () => {
        const result = await apiClient.patch(
          `/products/${productId}`,
          payload,
          await getRequestOptions(),
        );
        return validateProductResponse(result);
      },
    );
  }

  /** Publish (Active) or hide (Draft): sends only the flag, never images. */
  async function setProductPublished(id, published) {
    const productId = positiveId(id, "Product");
    if (typeof published !== "boolean") {
      throw new TypeError("Published must be true or false.");
    }
    return runMutationOnce(`published:${productId}:${published}`, async () => {
      const result = await apiClient.patch(
        `/products/${productId}/published`,
        { published },
        await getRequestOptions(),
      );
      return validateProductResponse(result);
    });
  }

  async function deleteProduct(id) {
    const productId = positiveId(id, "Product");
    return runMutationOnce(`delete-product:${productId}`, async () => {
      const result = await apiClient.delete(
        `/products/${productId}`,
        await getRequestOptions(),
      );
      return validateDeleteResponse(result, "Product");
    });
  }

  async function uploadMedia(path, file, mediaName) {
    if (!file || typeof file !== "object" || typeof file.type !== "string") {
      throw new TypeError(`A ${mediaName} file is required.`);
    }

    const body = new FormData();
    body.append("file", file);

    const result = await apiClient.post(
      path,
      body,
      await getRequestOptions(),
    );
    return validateUploadResponse(result, mediaName);
  }

  function uploadProductImage(file) {
    return uploadMedia("/products/upload-image", file, "image");
  }

  function uploadProductVideo(file) {
    return uploadMedia("/products/upload-video", file, "video");
  }

  async function createStandaloneVideo(title, url) {
    const normalizedTitle = typeof title === "string" ? title.trim() : "";
    const normalizedUrl = typeof url === "string" ? url.trim() : "";

    if (!normalizedTitle || normalizedTitle.length > 150) {
      throw new Error("Video title is required and must be valid.");
    }
    if (!isAllowedMediaUrl(normalizedUrl)) {
      throw new Error("Video must have a valid HTTPS URL.");
    }

    const body = { title: normalizedTitle, url: normalizedUrl };
    return runMutationOnce(
      `create-standalone-video:${JSON.stringify(body)}`,
      async () => {
        const result = await apiClient.post(
          "/products/standalone-video",
          body,
          await getRequestOptions(),
        );
        return validateStandaloneVideoResponse(result);
      },
    );
  }

  async function deleteStandaloneVideo(id) {
    const videoId = positiveId(id, "Standalone video");
    return runMutationOnce(`delete-standalone-video:${videoId}`, async () => {
      const result = await apiClient.delete(
        `/products/standalone-videos/${videoId}`,
        await getRequestOptions(),
      );
      return validateDeleteResponse(result, "Standalone video");
    });
  }

  return {
    listProducts,
    listProductsPage,
    listStandaloneVideos,
    createProduct,
    updateProduct,
    setProductPublished,
    deleteProduct,
    uploadProductImage,
    uploadProductVideo,
    createStandaloneVideo,
    deleteStandaloneVideo,
  };
}

export const adminProductsService = createAdminProductsService();
