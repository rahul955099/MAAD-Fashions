// Inventory, categories, reports and store-settings API clients.
// Authorization is enforced by the backend; these helpers only validate input
// before it is sent and check that responses have the expected shape.
import { api } from "./api.js";
import { adminPortalService } from "./adminPortal.js";
import { buildPageQuery, parsePageResponse } from "./pagination.js";

export const STOCK_STATUSES = ["in_stock", "low_stock", "out_of_stock"];
export const STOCK_STATUS_LABELS = Object.freeze({
  in_stock: "In stock",
  low_stock: "Low stock",
  out_of_stock: "Out of stock",
});
export const MANUAL_MOVEMENT_TYPES = ["STOCK_IN", "STOCK_OUT", "ADJUSTMENT"];
export const MOVEMENT_TYPES = [...MANUAL_MOVEMENT_TYPES, "ORDER_PLACED", "ORDER_CANCELLED"];
export const MOVEMENT_LABELS = Object.freeze({
  STOCK_IN: "Stock added",
  STOCK_OUT: "Stock removed",
  ADJUSTMENT: "Count corrected",
  ORDER_PLACED: "Order placed",
  ORDER_CANCELLED: "Order cancelled",
});
export const INVENTORY_SORTS = ["name_asc", "name_desc", "stock_asc", "stock_desc", "updated_desc"];
export const REPORT_PRESETS = ["today", "7d", "30d", "90d", "365d", "custom"];
export const REPORT_DATASETS = ["summary", "daily", "products", "categories"];
export const WEEK_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
export const MAX_ADJUSTMENT_QUANTITY = 1_000_000;
export const MAX_STOCK = 2_147_483_647;
export const MAX_LOW_STOCK_THRESHOLD = 100_000;
const TELUGU_TEXT = /[ఀ-౿]/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function positiveId(id, name) {
  const value = Number(id);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError(`${name} id must be a positive integer.`);
  }
  return value;
}

function assertRecord(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${name} did not return a valid record.`);
  }
  return value;
}

function assertArray(value, name) {
  if (!Array.isArray(value)) {
    throw new TypeError(`${name} did not return a valid list.`);
  }
  return value;
}

function wholeNumber(value) {
  if (value === "" || value === null || value === undefined) return NaN;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : NaN;
}

/** Same rule the backend applies: 0 = out, 1..threshold = low, above = in. */
export function stockStatus(stock, threshold) {
  if (stock <= 0) return "out_of_stock";
  if (stock <= threshold) return "low_stock";
  return "in_stock";
}

/**
 * Validates a stock change form and returns the request body plus a preview of
 * the resulting stock. Throws an Error with a user-facing message.
 */
export function buildAdjustmentPayload(form, currentStock) {
  const type = form?.type;
  if (!MANUAL_MOVEMENT_TYPES.includes(type)) {
    throw new Error("Choose what kind of stock change this is.");
  }
  const quantity = wholeNumber(form.quantity);
  const reason = String(form?.reason ?? "").trim();
  let resultingStock;

  if (type === "ADJUSTMENT") {
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > MAX_STOCK) {
      throw new Error("Enter the counted stock as a whole number, 0 or more.");
    }
    if (quantity === currentStock) {
      throw new Error("The counted stock is the same as the current stock.");
    }
    resultingStock = quantity;
  } else {
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_ADJUSTMENT_QUANTITY) {
      throw new Error(`Enter a whole number of units from 1 to ${MAX_ADJUSTMENT_QUANTITY.toLocaleString("en-IN")}.`);
    }
    if (type === "STOCK_OUT" && quantity > currentStock) {
      throw new Error(`Cannot remove ${quantity} units: only ${currentStock} in stock.`);
    }
    resultingStock = type === "STOCK_IN" ? currentStock + quantity : currentStock - quantity;
    if (resultingStock > MAX_STOCK) {
      throw new Error("That would exceed the maximum stock.");
    }
  }
  if (reason.length < 3 || reason.length > 200) {
    throw new Error("Give a reason of 3 to 200 characters.");
  }
  return {
    body: { type, quantity, reason, expectedStock: currentStock },
    resultingStock,
  };
}

export function buildThresholdPayload(value) {
  const threshold = wholeNumber(value);
  if (!Number.isSafeInteger(threshold) || threshold < 0 || threshold > MAX_LOW_STOCK_THRESHOLD) {
    throw new Error(`Enter a whole number from 0 to ${MAX_LOW_STOCK_THRESHOLD.toLocaleString("en-IN")}.`);
  }
  return { lowStockThreshold: threshold };
}

const textOrNull = (value) => {
  const text = String(value ?? "").trim();
  return text ? text : null;
};

/** Only the fields that changed are sent; name and slug are never sent. */
export function buildCategoryPayload(form, original) {
  const next = {
    displayName: String(form?.displayName ?? "").trim(),
    teluguName: textOrNull(form?.teluguName),
    description: textOrNull(form?.description),
    imageUrl: textOrNull(form?.imageUrl),
    imagePublicId: textOrNull(form?.imagePublicId),
    displayOrder: wholeNumber(form?.displayOrder),
    isActive: Boolean(form?.isActive),
  };
  if (!next.displayName || next.displayName.length > 60) {
    throw new Error("Enter a display name (up to 60 characters).");
  }
  if (next.teluguName !== null && (!TELUGU_TEXT.test(next.teluguName) || next.teluguName.length > 60)) {
    throw new Error("Write the Telugu name in Telugu script (up to 60 characters), or leave it empty.");
  }
  if (next.description !== null && next.description.length > 500) {
    throw new Error("Keep the description to 500 characters.");
  }
  if (!Number.isSafeInteger(next.displayOrder) || next.displayOrder < 0 || next.displayOrder > 999) {
    throw new Error("Display order must be a whole number from 0 to 999.");
  }
  if (next.imageUrl === null) next.imagePublicId = null;

  const body = {};
  for (const [key, value] of Object.entries(next)) {
    if ((original?.[key] ?? null) !== value) body[key] = value;
  }
  return body;
}

/** Validates the business-hours editor and returns the API shape (or null). */
export function buildBusinessHours(days) {
  if (!days) return null;
  const result = {};
  let openDays = 0;
  for (const day of WEEK_DAYS) {
    const entry = days[day];
    if (!entry) throw new Error(`Set the hours for ${day}.`);
    if (entry.closed) {
      // Same normalized shape the backend stores.
      result[day] = { closed: true, open: null, close: null };
      continue;
    }
    if (!TIME.test(entry.open || "") || !TIME.test(entry.close || "")) {
      throw new Error(`Enter opening and closing times for ${day}.`);
    }
    if (entry.open >= entry.close) {
      throw new Error(`${day}: the closing time must be after the opening time.`);
    }
    result[day] = { closed: false, open: entry.open, close: entry.close };
    openDays++;
  }
  if (!openDays) throw new Error("Open the store on at least one day, or clear the business hours.");
  return { days: result };
}

/**
 * Stable text form of stored hours. PostgreSQL JSONB does not keep key order,
 * so stored and edited hours are compared field by field in a fixed order.
 */
export function canonicalHours(hours) {
  const days = hours?.days;
  if (!days) return "null";
  return WEEK_DAYS.map((day) => {
    const d = days[day] ?? {};
    return d.closed ? `${day}:closed` : `${day}:${d.open ?? ""}-${d.close ?? ""}`;
  }).join("|");
}

const SETTINGS_TEXT_FIELDS = [
  "storeName",
  "storeDescription",
  "logoUrl",
  "contactEmail",
  "contactPhone",
  "addressLine1",
  "addressLine2",
  "city",
  "state",
  "pinCode",
  "country",
  "closureMessage",
  "ordersPausedMessage",
];

/** Returns only the changed settings; validates like the backend DTO. */
export function buildSettingsPayload(form, original) {
  const body = {};
  for (const field of SETTINGS_TEXT_FIELDS) {
    const value = textOrNull(form?.[field]);
    if ((original?.[field] ?? null) !== value) body[field] = value;
  }
  for (const field of ["temporarilyClosed", "acceptingOrders"]) {
    const value = Boolean(form?.[field]);
    if (Boolean(original?.[field]) !== value) body[field] = value;
  }
  const hours = form?.businessHoursEnabled ? buildBusinessHours(form.businessHours) : null;
  if (canonicalHours(hours) !== canonicalHours(original?.businessHours)) {
    body.businessHours = hours;
  }

  const email = body.contactEmail;
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) {
    throw new Error("Enter a valid contact email.");
  }
  if (body.contactPhone && !/^\+?[0-9][0-9 -]{6,18}[0-9]$/.test(body.contactPhone)) {
    throw new Error("Enter a valid phone number (digits, spaces, dashes, optional +).");
  }
  if (body.pinCode && !/^[1-9][0-9]{5}$/.test(body.pinCode)) {
    throw new Error("Enter a 6-digit PIN code.");
  }
  return body;
}

/** Query string for a report range (custom ranges need both dates). */
export function buildReportQuery({ range = "30d", from = "", to = "" } = {}, extra = {}) {
  if (!REPORT_PRESETS.includes(range)) {
    throw new RangeError("Choose a valid report range.");
  }
  const params = new URLSearchParams({ ...extra, range });
  if (range === "custom") {
    if (!DATE.test(from) || !DATE.test(to)) {
      throw new Error("Choose both a start and an end date.");
    }
    if (from > to) {
      throw new Error("The start date must be on or before the end date.");
    }
    params.set("from", from);
    params.set("to", to);
  }
  return `?${params.toString()}`;
}

// CSV exports are the one admin read allowed to run past the default timeout.
export const EXPORT_TIMEOUT_MS = 120_000;

export function createStoreOpsService({ apiClient = api, portal = adminPortalService } = {}) {
  const request = (method, path, body, options) =>
    portal.request(method, path, body, options);

  return {
    // ---- Inventory
    async inventorySummary() {
      const summary = assertRecord(await request("GET", "/admin/inventory/summary"), "Inventory summary");
      assertArray(summary.movementsLast30Days, "Inventory summary");
      return summary;
    },
    async listInventory(filters = {}) {
      return parsePageResponse(
        await request("GET", `/admin/inventory${buildPageQuery(filters)}`),
        "Inventory",
      );
    },
    async inventoryProduct(id) {
      return assertRecord(
        await request("GET", `/admin/inventory/${positiveId(id, "Product")}`),
        "Inventory product",
      );
    },
    async movements(id, filters = {}) {
      return parsePageResponse(
        await request("GET", `/admin/inventory/${positiveId(id, "Product")}/movements${buildPageQuery(filters)}`),
        "Stock history",
      );
    },
    async adjustStock(id, body) {
      const result = assertRecord(
        await request("POST", `/admin/inventory/${positiveId(id, "Product")}/adjustments`, body),
        "Stock change",
      );
      if (!Number.isSafeInteger(result.stock)) {
        throw new TypeError("The stock change was not confirmed.");
      }
      return result;
    },
    async updateThreshold(id, value) {
      return assertRecord(
        await request("PATCH", `/admin/inventory/${positiveId(id, "Product")}/threshold`, buildThresholdPayload(value)),
        "Low-stock threshold",
      );
    },

    // ---- Categories
    async listCategories(filters = {}) {
      return parsePageResponse(
        await request("GET", `/admin/categories${buildPageQuery(filters)}`),
        "Categories",
      );
    },
    async updateCategory(id, body) {
      return assertRecord(
        await request("PATCH", `/admin/categories/${positiveId(id, "Category")}`, body),
        "Category",
      );
    },

    // ---- Reports
    async reportOverview(range) {
      const report = assertRecord(
        await request("GET", `/admin/reports/overview${buildReportQuery(range)}`),
        "Report",
      );
      assertRecord(report.orders, "Report");
      assertArray(report.trend, "Report");
      return report;
    },
    async exportReport(range, dataset) {
      if (!REPORT_DATASETS.includes(dataset)) {
        throw new RangeError("Choose a valid export.");
      }
      // A large export can take longer than the 20 s default for GET requests.
      const csv = await request(
        "GET",
        `/admin/reports/export${buildReportQuery(range, { dataset })}`,
        undefined,
        { timeoutMs: EXPORT_TIMEOUT_MS },
      );
      if (typeof csv !== "string") {
        throw new TypeError("The export did not return a CSV file.");
      }
      return csv;
    },

    // ---- Store settings (Super Admin)
    async getSettings() {
      const result = assertRecord(await request("GET", "/admin/settings"), "Store settings");
      assertRecord(result.settings, "Store settings");
      assertRecord(result.policies, "Store settings");
      return result;
    },
    async updateSettings(body) {
      if (!body || !Object.keys(body).length) {
        throw new Error("Nothing has changed.");
      }
      return assertRecord(await request("PATCH", "/admin/settings", body), "Store settings");
    },

    // ---- Public (storefront)
    async publicCategories() {
      return assertArray(await apiClient.get("/categories"), "Categories");
    },
    async publicSettings() {
      return assertRecord(await apiClient.get("/settings/public"), "Store settings");
    },
  };
}

export const storeOpsService = createStoreOpsService();
