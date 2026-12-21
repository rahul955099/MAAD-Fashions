import { api } from "./api.js";
import { authService } from "./auth.js";
import { buildPageQuery, parsePageResponse } from "./pagination.js";
import { isAllowedMediaUrl } from "./mediaUrl.js";

export const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

// Payment labels the admin order list can filter by ("pending" = not paid or failed).
export const ORDER_PAYMENT_FILTERS = ["paid", "pending", "failed"];

export const CUSTOM_ORDER_STATUSES = [
  "PENDING",
  "REVIEWING",
  "ACCEPTED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];

// Allowed staff moves for custom orders. Must match the server table
// (backend/src/custom-orders/custom-orders.service.ts). Completed and
// Cancelled are final.
export const CUSTOM_ORDER_NEXT_STATUSES = Object.freeze({
  PENDING: ["REVIEWING", "CANCELLED"],
  REVIEWING: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
});

/** The current status followed by the statuses staff may move it to. */
export function customOrderStatusChoices(current) {
  const status = String(current || "").toUpperCase();
  if (!CUSTOM_ORDER_STATUSES.includes(status)) return [];
  return [status, ...CUSTOM_ORDER_NEXT_STATUSES[status]];
}

export const STYLE_STORY_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

function positiveId(id, name) {
  const value = Number(id);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError(`${name} id must be a positive integer.`);
  }
  return value;
}

function assertArray(value, name) {
  if (!Array.isArray(value)) {
    throw new TypeError(`${name} did not return a valid list.`);
  }
  return value;
}

function assertRecord(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${name} did not return a valid record.`);
  }
  return value;
}

function assertSuccess(value, name) {
  assertRecord(value, name);
  if (value.success !== true) {
    throw new TypeError(`${name} was not confirmed.`);
  }
  return value;
}

function normalizeOptionalString(value, name, maxLength) {
  const normalized =
    typeof value === "string" ? value.trim() : "";
  if (normalized.length > maxLength) {
    throw new Error(`${name} must be ${maxLength} characters or fewer.`);
  }
  return normalized;
}

function normalizeHttpsUrl(value, name) {
  const normalized = normalizeOptionalString(value, name, 2048);
  if (!normalized) return "";
  try {
    const url = new URL(normalized);
    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      throw new Error(`${name} must be a valid HTTPS URL.`);
    }
  } catch {
    throw new Error(`${name} must be a valid HTTPS URL.`);
  }
  return normalized;
}

function normalizeMediaUrl(value, name) {
  const normalized = normalizeOptionalString(value, name, 2048);
  if (!normalized) return "";
  if (!isAllowedMediaUrl(normalized)) {
    throw new Error(`${name} must be a valid HTTPS URL.`);
  }
  return normalized;
}

export function createAdminPortalService({
  apiClient = api,
  authentication = authService,
} = {}) {
  const pendingMutations = new Map();

  async function getOptions() {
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

  // requestOptions carries API client options such as timeoutMs. The admin
  // auth is applied last, so a caller can never replace or drop the token.
  async function request(method, path, body, requestOptions = {}) {
    const options = { ...requestOptions, ...(await getOptions()) };
    const verb = method.toLowerCase();
    // get/delete take (path, options); post/patch take (path, body, options)
    // even when there is no body, or the auth options would be sent as the
    // body and the request would go out without a token.
    if (verb === "get" || verb === "delete") {
      return apiClient[verb](path, options);
    }
    return apiClient[verb](path, body, options);
  }

  function mutationOnce(key, operation) {
    if (pendingMutations.has(key)) {
      return pendingMutations.get(key);
    }
    const promise = Promise.resolve().then(operation);
    const tracked = promise.finally(() => {
      if (pendingMutations.get(key) === tracked) {
        pendingMutations.delete(key);
      }
    });
    pendingMutations.set(key, tracked);
    return tracked;
  }

  async function getDashboard() {
    const result = await request("GET", "/admin/dashboard");
    assertRecord(result, "Admin dashboard");
    if (result.success !== true || !result.stats) {
      throw new TypeError("The admin dashboard response is incomplete.");
    }
    return result;
  }

  async function listOrders() {
    return assertArray(await request("GET", "/orders"), "Admin orders");
  }

  async function listOrdersPage({ page, limit, status, search, payment } = {}) {
    if (status && !ORDER_STATUSES.includes(status)) {
      throw new Error("Please select a valid order status.");
    }
    if (payment && !ORDER_PAYMENT_FILTERS.includes(payment)) {
      throw new Error("Please select a valid payment status.");
    }
    const query = buildPageQuery({ page, limit, status, payment, search });
    const response = await request("GET", `/orders${query}`);
    const result = parsePageResponse(response, "Admin orders");
    // Store-wide totals per status (summary cards). Missing or malformed
    // values count as 0 rather than breaking the page.
    const counts = response?.statusCounts;
    result.statusCounts = Object.fromEntries(
      ORDER_STATUSES.map((name) => {
        const value = counts && typeof counts === "object" ? counts[name] : 0;
        return [name, Number.isSafeInteger(value) && value >= 0 ? value : 0];
      }),
    );
    return result;
  }

  async function updateOrderStatus(id, status) {
    const orderId = positiveId(id, "Order");
    if (!ORDER_STATUSES.includes(status)) {
      throw new Error("Please select a valid order status.");
    }
    return mutationOnce(`order-status:${orderId}:${status}`, () =>
      request("PATCH", `/orders/${orderId}/status`, { status }),
    );
  }

  async function listCustomers() {
    return assertArray(await request("GET", "/customers"), "Customers");
  }

  async function listCustomersPage({ page, limit, search } = {}) {
    const query = buildPageQuery({ page, limit, search });
    return parsePageResponse(
      await request("GET", `/customers${query}`),
      "Customers",
    );
  }

  async function getCustomer(id) {
    return request("GET", `/customers/${positiveId(id, "Customer")}`);
  }

  async function listContacts() {
    return assertArray(await request("GET", "/contact"), "Contact messages");
  }

  async function getContact(id) {
    return request("GET", `/contact/${positiveId(id, "Contact message")}`);
  }

  async function deleteContact(id) {
    const contactId = positiveId(id, "Contact message");
    return mutationOnce(`delete-contact:${contactId}`, async () =>
      assertSuccess(
        await request("DELETE", `/contact/${contactId}`),
        "Contact message deletion",
      ),
    );
  }

  async function listCustomOrders() {
    return assertArray(
      await request("GET", "/custom-orders"),
      "Custom orders",
    );
  }

  async function getCustomOrder(id) {
    return request(
      "GET",
      `/custom-orders/${positiveId(id, "Custom order")}`,
    );
  }

  async function updateCustomOrderStatus(id, status) {
    const orderId = positiveId(id, "Custom order");
    if (!CUSTOM_ORDER_STATUSES.includes(status)) {
      throw new Error("Please select a valid custom-order status.");
    }
    return mutationOnce(`custom-status:${orderId}:${status}`, () =>
      request("PATCH", `/custom-orders/${orderId}/status`, { status }),
    );
  }

  async function listStyleStories() {
    return assertArray(
      await request("GET", "/style-stories/admin/all"),
      "Style Stories",
    );
  }

  async function updateStyleStory(id, status, featured) {
    const storyId = positiveId(id, "Style Story");
    if (!STYLE_STORY_STATUSES.includes(status)) {
      throw new Error("Please select a valid Style Story status.");
    }
    if (typeof featured !== "boolean") {
      throw new Error("Featured status must be a boolean.");
    }
    return mutationOnce(
      `story:${storyId}:${status}:${featured}`,
      () =>
        request("PATCH", `/style-stories/admin/${storyId}`, {
          status,
          featured,
        }),
    );
  }

  async function deleteStyleStory(id) {
    const storyId = positiveId(id, "Style Story");
    return mutationOnce(`delete-story:${storyId}`, () =>
      request("DELETE", `/style-stories/admin/${storyId}`),
    );
  }

  async function listStalls() {
    return assertArray(await request("GET", "/stalls"), "Stalls");
  }

  async function saveStall(id, form) {
    const payload = {
      date: normalizeOptionalString(form?.date, "Date", 50),
      fullDate: normalizeOptionalString(form?.fullDate, "Full date", 100),
      time: normalizeOptionalString(form?.time, "Time", 50),
      location: normalizeOptionalString(form?.location, "Location", 250),
      isActive: Boolean(form?.isActive),
    };
    if (!payload.date || !payload.fullDate || !payload.time || !payload.location) {
      throw new Error("Date, full date, time and location are required.");
    }
    if (id) {
      return mutationOnce(`stall:${positiveId(id, "Stall")}:${JSON.stringify(payload)}`, () =>
        request("PATCH", `/stalls/${positiveId(id, "Stall")}`, payload),
      );
    }
    return mutationOnce(`create-stall:${JSON.stringify(payload)}`, () =>
      request("POST", "/stalls", payload),
    );
  }

  async function deleteStall(id) {
    const stallId = positiveId(id, "Stall");
    return mutationOnce(`delete-stall:${stallId}`, () =>
      request("DELETE", `/stalls/${stallId}`),
    );
  }

  async function listCarousel() {
    return assertArray(
      await request("GET", "/carousel/admin"),
      "Carousel images",
    );
  }

  async function saveCarousel(id, form) {
    const payload = {
      altText: normalizeOptionalString(form?.altText, "Alt text", 300) || undefined,
      sortOrder: Number(form?.sortOrder ?? 0),
      isActive: Boolean(form?.isActive),
      ...(id ? {} : {}),
    };
    if (
      !Number.isSafeInteger(payload.sortOrder) ||
      payload.sortOrder < 0 ||
      payload.sortOrder > 2147483647
    ) {
      throw new Error("Sort order must be a valid non-negative integer.");
    }
    if (id) {
      const url = normalizeMediaUrl(form?.url, "Image URL");
      if (!url) throw new Error("Image URL is required.");
      payload.url = url;
      return mutationOnce(
        `carousel:${positiveId(id, "Carousel image")}:${JSON.stringify(payload)}`,
        () => request("PATCH", `/carousel/${positiveId(id, "Carousel image")}`, payload),
      );
    }
    throw new Error("Create carousel records through the image upload action.");
  }

  async function uploadCarousel(file, form) {
    if (!file?.type || !["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      throw new Error("Upload a JPG, PNG or WEBP image no larger than 5 MB.");
    }
    const body = new FormData();
    body.append("file", file);
    body.append("altText", normalizeOptionalString(form?.altText, "Alt text", 300));
    body.append("sortOrder", String(Number(form?.sortOrder ?? 0)));
    body.append("isActive", String(Boolean(form?.isActive)));
    return request("POST", "/carousel/upload", body);
  }

  async function deleteCarousel(id) {
    const imageId = positiveId(id, "Carousel image");
    return mutationOnce(`delete-carousel:${imageId}`, () =>
      request("DELETE", `/carousel/${imageId}`),
    );
  }

  async function listLargeCollections() {
    return assertArray(
      await request("GET", "/large-collections/admin"),
      "Large collection images",
    );
  }

  async function saveLargeCollection(id, form) {
    const title = normalizeOptionalString(form?.title, "Title", 200);
    if (!title) throw new Error("Title is required.");
    const payload = {
      title,
      eyebrow: normalizeOptionalString(form?.eyebrow, "Eyebrow", 100) || undefined,
      subtitle: normalizeOptionalString(form?.subtitle, "Subtitle", 500) || undefined,
      altText: normalizeOptionalString(form?.altText, "Alt text", 300) || undefined,
      link: normalizeOptionalString(form?.link, "Link", 2048) || undefined,
      sortOrder: Number(form?.sortOrder ?? 0),
      isActive: Boolean(form?.isActive),
    };
    if (
      !Number.isSafeInteger(payload.sortOrder) ||
      payload.sortOrder < 0 ||
      payload.sortOrder > 2147483647
    ) {
      throw new Error("Sort order must be a valid non-negative integer.");
    }
    if (payload.link) payload.link = normalizeHttpsUrl(payload.link, "Link");
    if (id) {
      const url = normalizeMediaUrl(form?.url, "Image URL");
      if (url) payload.url = url;
      return mutationOnce(
        `large:${positiveId(id, "Large collection image")}:${JSON.stringify(payload)}`,
        () => request("PATCH", `/large-collections/${positiveId(id, "Large collection image")}`, payload),
      );
    }
    throw new Error("Create large collection records through the image upload action.");
  }

  async function uploadLargeCollection(file, form) {
    if (!file?.type || !["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      throw new Error("Upload a JPG, PNG or WEBP image no larger than 5 MB.");
    }
    const title = normalizeOptionalString(form?.title, "Title", 200);
    if (!title) throw new Error("Title is required.");
    const body = new FormData();
    body.append("file", file);
    body.append("title", title);
    body.append("eyebrow", normalizeOptionalString(form?.eyebrow, "Eyebrow", 100));
    body.append("subtitle", normalizeOptionalString(form?.subtitle, "Subtitle", 500));
    body.append("altText", normalizeOptionalString(form?.altText, "Alt text", 300));
    body.append("link", normalizeOptionalString(form?.link, "Link", 2048));
    body.append("sortOrder", String(Number(form?.sortOrder ?? 0)));
    body.append("isActive", String(Boolean(form?.isActive)));
    return request("POST", "/large-collections/upload", body);
  }

  async function deleteLargeCollection(id) {
    const imageId = positiveId(id, "Large collection image");
    return mutationOnce(`delete-large:${imageId}`, () =>
      request("DELETE", `/large-collections/${imageId}`),
    );
  }

  return {
    request,
    getDashboard,
    listOrders,
    listOrdersPage,
    updateOrderStatus,
    listCustomers,
    listCustomersPage,
    getCustomer,
    listContacts,
    getContact,
    deleteContact,
    listCustomOrders,
    getCustomOrder,
    updateCustomOrderStatus,
    listStyleStories,
    updateStyleStory,
    deleteStyleStory,
    listStalls,
    saveStall,
    deleteStall,
    listCarousel,
    saveCarousel,
    uploadCarousel,
    deleteCarousel,
    listLargeCollections,
    saveLargeCollection,
    uploadLargeCollection,
    deleteLargeCollection,
  };
}

export const adminPortalService = createAdminPortalService();
