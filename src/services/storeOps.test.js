import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  WEEK_DAYS,
  buildAdjustmentPayload,
  buildBusinessHours,
  buildCategoryPayload,
  buildReportQuery,
  buildSettingsPayload,
  buildThresholdPayload,
  createStoreOpsService,
  EXPORT_TIMEOUT_MS,
  stockStatus,
} from "./storeOps.js";

function fakePortal(responses = []) {
  const calls = [];
  return {
    calls,
    request: async (method, path, body, options) => {
      calls.push({ method, path, body, options });
      return responses.shift();
    },
  };
}

const openWeek = () =>
  Object.fromEntries(WEEK_DAYS.map((day) => [day, { closed: false, open: "10:00", close: "20:00" }]));

describe("stock rules", () => {
  it("matches the backend status rule", () => {
    assert.equal(stockStatus(0, 5), "out_of_stock");
    assert.equal(stockStatus(5, 5), "low_stock");
    assert.equal(stockStatus(6, 5), "in_stock");
    assert.equal(stockStatus(1, 0), "in_stock");
  });

  it("builds adjustments with a preview and the stock the admin saw", () => {
    assert.deepEqual(
      buildAdjustmentPayload({ type: "STOCK_IN", quantity: "4", reason: "  New delivery " }, 6),
      { body: { type: "STOCK_IN", quantity: 4, reason: "New delivery", expectedStock: 6 }, resultingStock: 10 },
    );
    assert.equal(buildAdjustmentPayload({ type: "STOCK_OUT", quantity: 6, reason: "Damaged" }, 6).resultingStock, 0);
    assert.equal(buildAdjustmentPayload({ type: "ADJUSTMENT", quantity: 0, reason: "Count" }, 6).resultingStock, 0);
  });

  it("refuses impossible adjustments before they are sent", () => {
    assert.throws(() => buildAdjustmentPayload({ type: "STOCK_OUT", quantity: 7, reason: "Damaged" }, 6), /only 6 in stock/);
    assert.throws(() => buildAdjustmentPayload({ type: "STOCK_IN", quantity: 0, reason: "Zero" }, 6), /from 1/);
    assert.throws(() => buildAdjustmentPayload({ type: "STOCK_IN", quantity: 1.5, reason: "Half" }, 6), /whole number/);
    assert.throws(() => buildAdjustmentPayload({ type: "STOCK_IN", quantity: "", reason: "Empty" }, 6), /whole number/);
    assert.throws(() => buildAdjustmentPayload({ type: "ADJUSTMENT", quantity: 6, reason: "Same" }, 6), /same as the current/);
    assert.throws(() => buildAdjustmentPayload({ type: "STOCK_IN", quantity: 1, reason: "x" }, 6), /reason/);
    assert.throws(() => buildAdjustmentPayload({ type: "ORDER_PLACED", quantity: 1, reason: "Fake" }, 6), /kind of stock change/);
  });

  it("validates thresholds", () => {
    assert.deepEqual(buildThresholdPayload("3"), { lowStockThreshold: 3 });
    assert.deepEqual(buildThresholdPayload(0), { lowStockThreshold: 0 });
    assert.throws(() => buildThresholdPayload(-1), /0 to/);
    assert.throws(() => buildThresholdPayload(""), /0 to/);
  });
});

describe("category form", () => {
  const original = {
    displayName: "Sarees",
    teluguName: null,
    description: null,
    imageUrl: "https://res.cloudinary.com/demo/x.png",
    imagePublicId: "x",
    displayOrder: 2,
    isActive: true,
  };

  it("sends only changed fields and never name or slug", () => {
    const body = buildCategoryPayload(
      { ...original, teluguName: " చీరలు ", name: "Shoes", slug: "shoes" },
      original,
    );
    assert.deepEqual(body, { teluguName: "చీరలు" });
    assert.deepEqual(buildCategoryPayload({ ...original }, original), {});
  });

  it("clears the image id with the image and validates input", () => {
    assert.deepEqual(buildCategoryPayload({ ...original, imageUrl: "" }, original), {
      imageUrl: null,
      imagePublicId: null,
    });
    assert.throws(() => buildCategoryPayload({ ...original, teluguName: "Sarees" }, original), /Telugu script/);
    assert.throws(() => buildCategoryPayload({ ...original, displayName: " " }, original), /display name/);
    assert.throws(() => buildCategoryPayload({ ...original, displayOrder: -1 }, original), /0 to 999/);
  });
});

describe("store settings form", () => {
  it("normalizes business hours like the backend", () => {
    const days = openWeek();
    days.SUN = { closed: true, open: "10:00", close: "11:00" };
    const hours = buildBusinessHours(days);
    assert.deepEqual(hours.days.SUN, { closed: true, open: null, close: null });
    assert.throws(() => buildBusinessHours({ ...openWeek(), MON: { closed: false, open: "20:00", close: "10:00" } }), /after the opening/);
    assert.throws(
      () => buildBusinessHours(Object.fromEntries(WEEK_DAYS.map((d) => [d, { closed: true }]))),
      /at least one day/,
    );
  });

  it("sends only changed settings and validates contact fields", () => {
    const original = { storeName: null, city: "Hyderabad", acceptingOrders: true, temporarilyClosed: false, businessHours: null };
    assert.deepEqual(
      buildSettingsPayload({ ...original, storeName: " MAAD ", acceptingOrders: false, businessHoursEnabled: false }, original),
      { storeName: "MAAD", acceptingOrders: false },
    );
    const hours = buildBusinessHours(openWeek());
    assert.deepEqual(
      buildSettingsPayload({ ...original, businessHoursEnabled: true, businessHours: openWeek() }, original),
      { businessHours: hours },
    );
    // Unchanged hours are not re-sent, even when the database returns the
    // JSON keys in a different order (PostgreSQL JSONB sorts them).
    const reordered = {
      days: Object.fromEntries(
        [...WEEK_DAYS].sort().map((d) => [d, { open: "10:00", close: "20:00", closed: false }]),
      ),
    };
    assert.deepEqual(
      buildSettingsPayload({ ...original, businessHours: openWeek(), businessHoursEnabled: true }, { ...original, businessHours: reordered }),
      {},
    );
    assert.throws(() => buildSettingsPayload({ contactEmail: "nope" }, {}), /valid contact email/);
    assert.throws(() => buildSettingsPayload({ pinCode: "05001" }, {}), /6-digit/);
    assert.throws(() => buildSettingsPayload({ contactPhone: "call me" }, {}), /phone/);
  });
});

describe("report ranges", () => {
  it("builds preset and custom queries", () => {
    assert.equal(buildReportQuery({ range: "7d" }), "?range=7d");
    assert.equal(
      buildReportQuery({ range: "custom", from: "2026-11-01", to: "2026-11-30" }, { dataset: "daily" }),
      "?dataset=daily&range=custom&from=2026-11-01&to=2026-11-30",
    );
    assert.throws(() => buildReportQuery({ range: "forever" }), /valid report range/);
    assert.throws(() => buildReportQuery({ range: "custom", from: "2026-11-30", to: "2026-11-01" }), /on or before/);
    assert.throws(() => buildReportQuery({ range: "custom", from: "", to: "2026-11-01" }), /both/);
  });
});

describe("store operations service", () => {
  it("calls the real admin endpoints", async () => {
    const page = { items: [], page: 1, limit: 20, total: 0, totalPages: 0 };
    const portal = fakePortal([
      page,
      { productId: 4, stock: 9, movement: {} },
      { productId: 4, lowStockThreshold: 2 },
      page,
      { id: 2 },
      { orders: {}, trend: [] },
      "Metric,Value\r\n",
      { settings: {}, policies: {} },
    ]);
    const service = createStoreOpsService({ portal });

    await service.listInventory({ page: 1, status: "low_stock", search: "" });
    await service.adjustStock(4, { type: "STOCK_IN", quantity: 3, reason: "Delivery", expectedStock: 6 });
    await service.updateThreshold(4, "2");
    await service.listCategories({ page: 1, status: "active" });
    await service.updateCategory(2, { isActive: false });
    await service.reportOverview({ range: "90d" });
    await service.exportReport({ range: "today" }, "summary");
    await service.getSettings();

    assert.deepEqual(
      portal.calls.map((c) => `${c.method} ${c.path}`),
      [
        "GET /admin/inventory?page=1&limit=20&status=low_stock",
        "POST /admin/inventory/4/adjustments",
        "PATCH /admin/inventory/4/threshold",
        "GET /admin/categories?page=1&limit=20&status=active",
        "PATCH /admin/categories/2",
        "GET /admin/reports/overview?range=90d",
        "GET /admin/reports/export?dataset=summary&range=today",
        "GET /admin/settings",
      ],
    );
    assert.deepEqual(portal.calls[2].body, { lowStockThreshold: 2 });
  });

  it("gives CSV exports a 120 s timeout and leaves other requests on the default", async () => {
    const portal = fakePortal([{ orders: {}, trend: [] }, "Metric,Value\r\n"]);
    const service = createStoreOpsService({ portal });

    await service.reportOverview({ range: "7d" });
    await service.exportReport({ range: "7d" }, "summary");

    assert.equal(EXPORT_TIMEOUT_MS, 120_000);
    assert.equal(portal.calls[0].options, undefined);
    assert.deepEqual(portal.calls[1].options, { timeoutMs: 120_000 });
  });

  it("rejects bad ids, empty updates and malformed responses", async () => {
    const service = createStoreOpsService({ portal: fakePortal([{ productId: 1 }, [], 42]) });
    await assert.rejects(service.adjustStock(0, {}), /positive integer/);
    await assert.rejects(service.updateSettings({}), /Nothing has changed/);
    await assert.rejects(service.exportReport({ range: "7d" }, "customers"), /valid export/);
    await assert.rejects(service.adjustStock(1, {}), /not confirmed/);
    await assert.rejects(service.inventorySummary(), /valid record/);
    await assert.rejects(service.exportReport({ range: "7d" }, "daily"), /CSV/);
  });

  it("reads public categories and settings without the admin portal", async () => {
    const calls = [];
    const apiClient = {
      get: async (path) => {
        calls.push(path);
        return path === "/categories" ? [{ slug: "sarees" }] : { acceptingOrders: true };
      },
    };
    const service = createStoreOpsService({ apiClient, portal: fakePortal() });
    assert.deepEqual(await service.publicCategories(), [{ slug: "sarees" }]);
    assert.deepEqual(await service.publicSettings(), { acceptingOrders: true });
    assert.deepEqual(calls, ["/categories", "/settings/public"]);
  });
});
