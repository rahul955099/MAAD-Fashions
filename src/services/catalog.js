import { api } from "./api.js";
import { buildPageQuery, parsePageResponse } from "./pagination.js";
import { offeredSizes } from "./productSizes.js";

function normalizeProduct(product) {
  if (!product || typeof product !== "object") {
    throw new TypeError("Invalid product response.");
  }

  const id = Number(product.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TypeError("Product response must include a numeric id.");
  }

  // price is what the customer pays (the discount price when there is one),
  // matching what the server charges. compareAtPrice is the regular price,
  // shown struck through, and is set only for a real discount.
  const regularPrice = Number(product.price ?? 0);
  const salePrice =
    product.salePrice === null || product.salePrice === undefined
      ? NaN
      : Number(product.salePrice);
  const discounted =
    Number.isFinite(salePrice) &&
    Number.isFinite(regularPrice) &&
    salePrice >= 0 &&
    salePrice < regularPrice;
  const price = discounted ? salePrice : regularPrice;
  const stock = Number(product.stock ?? 0);

  return {
    ...product,
    id,
    name: typeof product.name === "string" ? product.name : "",
    description:
      typeof product.description === "string" ? product.description : "",
    price: Number.isFinite(price) ? price : 0,
    compareAtPrice: discounted ? regularPrice : null,
    category: typeof product.category === "string" ? product.category : "",
    subCategory:
      typeof product.subCategory === "string" ? product.subCategory : "",
    teluguName:
      typeof product.teluguName === "string" && product.teluguName
        ? product.teluguName
        : null,
    stock: Number.isFinite(stock) ? stock : 0,
    images: Array.isArray(product.images) ? product.images : [],
    videos: Array.isArray(product.videos) ? product.videos : [],
    sizes: offeredSizes(product),
  };
}

function normalizeProducts(response) {
  if (!Array.isArray(response)) {
    throw new TypeError("The products endpoint did not return a product list.");
  }

  return response.map(normalizeProduct);
}

function normalizeVideos(response) {
  if (!Array.isArray(response)) {
    throw new TypeError("The standalone videos endpoint did not return a list.");
  }

  return response
    .filter((video) => video && typeof video === "object")
    .map((video) => ({
      ...video,
      url: typeof video.url === "string" ? video.url : "",
      title: typeof video.title === "string" ? video.title : "",
    }))
    .filter((video) => video.url);
}

function normalizeFilter(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

export function filterCatalogItems(
  items,
  { category = "", subCategory = "", search = "" } = {},
) {
  const selectedCategory = normalizeFilter(category);
  const selectedSubCategory = normalizeFilter(subCategory);
  const searchTerm = normalizeFilter(search);

  return items.filter((item) => {
    if (
      selectedCategory &&
      normalizeFilter(item?.category) !== selectedCategory
    ) {
      return false;
    }

    if (
      selectedSubCategory &&
      normalizeFilter(item?.subCategory) !== selectedSubCategory
    ) {
      return false;
    }

    if (!searchTerm) {
      return true;
    }

    return [
      item?.name,
      item?.category,
      item?.subCategory,
      item?.description,
    ].some((value) => normalizeFilter(value).includes(searchTerm));
  });
}

// Public catalogue reads are safe to repeat, so they ride out a backend that
// is waking up or briefly unavailable (network error, timeout, 502/503/504).
// Catalog reads keep retrying while a sleeping backend wakes (up to ~75 s).
export const CATALOG_REQUEST_OPTIONS = Object.freeze({
  retries: 8,
  retryBudgetMs: 75_000,
});

export function createCatalogService(apiClient = api) {
  const pendingRequests = new Map();

  function requestOnce(key, request) {
    const pending = pendingRequests.get(key);
    if (pending) {
      return pending;
    }

    const requestPromise = Promise.resolve().then(request);
    const trackedRequest = requestPromise.finally(() => {
      if (pendingRequests.get(key) === trackedRequest) {
        pendingRequests.delete(key);
      }
    });

    pendingRequests.set(key, trackedRequest);
    return trackedRequest;
  }

  function getProducts() {
    return requestOnce("products", async () =>
      normalizeProducts(await apiClient.get("/products", CATALOG_REQUEST_OPTIONS)),
    );
  }

  function getProductsPage({ page, limit, search, category, sort } = {}) {
    const query = buildPageQuery({ page, limit, search, category, sort });
    return requestOnce(`products-page:${query}`, async () =>
      parsePageResponse(
        await apiClient.get(`/products${query}`, CATALOG_REQUEST_OPTIONS),
        "Products",
        normalizeProducts,
      ),
    );
  }

  function getProductById(id) {
    const productId = Number(id);
    if (!Number.isSafeInteger(productId) || productId <= 0) {
      throw new TypeError("Product id must be a positive integer.");
    }

    return requestOnce(`product:${productId}`, async () =>
      normalizeProduct(await apiClient.get(`/products/${productId}`, CATALOG_REQUEST_OPTIONS)),
    );
  }

  function getStandaloneVideos() {
    return requestOnce("standalone-videos", async () =>
      normalizeVideos(await apiClient.get("/products/standalone-videos", CATALOG_REQUEST_OPTIONS)),
    );
  }

  return { getProducts, getProductsPage, getProductById, getStandaloneVideos };
}

export const catalogService = createCatalogService();
