import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAdminPortalService } from "./adminPortal.js";
import { createAdminProductsService } from "./adminProducts.js";
import { createCatalogService } from "./catalog.js";
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  buildPageQuery,
  parsePageResponse,
} from "./pagination.js";

const authentication = {
  restoreSession: async () => ({ status: "authenticated", hasToken: true }),
  isAuthenticated: () => true,
  getToken: () => "admin-token",
};

function createApiMock(responses) {
  const calls = [];
  return {
    calls,
    apiClient: {
      get: async (path, options) => {
        calls.push({ path, options });
        const pathname = path.split("?")[0];
        const response = responses[pathname];
        if (response instanceof Error) throw response;
        return response;
      },
    },
  };
}

function envelope(items, overrides = {}) {
  return {
    items,
    page: 1,
    limit: DEFAULT_PAGE_LIMIT,
    total: items.length,
    totalPages: items.length ? 1 : 0,
    ...overrides,
  };
}

describe("pagination helpers", () => {
  it("always sends page and limit, using defaults when omitted", () => {
    assert.equal(buildPageQuery(), `?page=1&limit=${DEFAULT_PAGE_LIMIT}`);
    assert.equal(buildPageQuery({ page: 3, limit: 50 }), "?page=3&limit=50");
  });

  it("encodes filters and omits blank ones", () => {
    assert.equal(
      buildPageQuery({ page: 2, limit: 10, search: " silk & gold ", status: "" }),
      "?page=2&limit=10&search=silk+%26+gold",
    );
  });

  it("rejects invalid page and limit values before any request", () => {
    for (const options of [
      { page: 0 },
      { page: -1 },
      { page: 1.5 },
      { page: "abc" },
      { limit: 0 },
      { limit: MAX_PAGE_LIMIT + 1 },
    ]) {
      assert.throws(() => buildPageQuery(options), RangeError);
    }
  });

  it("validates the envelope and keeps total and totalPages", () => {
    const parsed = parsePageResponse(
      envelope([{ id: 1 }], { page: 2, limit: 1, total: 5, totalPages: 5 }),
      "Things",
    );
    assert.deepEqual(parsed, {
      items: [{ id: 1 }],
      page: 2,
      limit: 1,
      total: 5,
      totalPages: 5,
    });
  });

  it("accepts an empty page", () => {
    assert.deepEqual(parsePageResponse(envelope([]), "Things").items, []);
  });

  it("rejects legacy arrays and malformed envelopes", () => {
    for (const value of [
      [],
      null,
      { items: [] },
      { ...envelope([]), total: -1 },
      { ...envelope([]), page: 0 },
      { ...envelope([]), items: "nope" },
    ]) {
      assert.throws(() => parsePageResponse(value, "Things"), TypeError);
    }
  });
});

describe("admin portal paginated lists", () => {
  it("requests a page of orders with filters and admin auth", async () => {
    const { apiClient, calls } = createApiMock({
      "/orders": envelope([{ id: 9 }], { total: 41, totalPages: 3 }),
    });
    const service = createAdminPortalService({ apiClient, authentication });

    const result = await service.listOrdersPage({
      page: 1,
      limit: 20,
      status: "PENDING",
      search: "MAAD-",
    });

    assert.equal(calls[0].path, "/orders?page=1&limit=20&status=PENDING&search=MAAD-");
    assert.equal(calls[0].options.auth.context, "admin");
    assert.equal(result.total, 41);
    assert.equal(result.totalPages, 3);
  });

  it("passes the payment filter and keeps the per-status totals", async () => {
    const { apiClient, calls } = createApiMock({
      "/orders": {
        ...envelope([{ id: 9 }], { total: 1, totalPages: 1 }),
        statusCounts: { PENDING: 3, DELIVERED: 7, SHIPPED: -1, CANCELLED: "x" },
      },
    });
    const service = createAdminPortalService({ apiClient, authentication });

    const result = await service.listOrdersPage({ page: 2, payment: "paid" });

    assert.equal(calls[0].path, "/orders?page=2&limit=20&payment=paid");
    assert.deepEqual(result.statusCounts, {
      PENDING: 3,
      CONFIRMED: 0,
      PROCESSING: 0,
      SHIPPED: 0,
      DELIVERED: 7,
      CANCELLED: 0,
    });
  });

  it("treats missing per-status totals as zero", async () => {
    const { apiClient } = createApiMock({ "/orders": envelope([]) });
    const service = createAdminPortalService({ apiClient, authentication });

    const result = await service.listOrdersPage({ page: 1 });

    assert.equal(result.statusCounts.PENDING, 0);
  });

  it("rejects unknown payment filters before calling the API", async () => {
    const { apiClient, calls } = createApiMock({});
    const service = createAdminPortalService({ apiClient, authentication });

    await assert.rejects(
      service.listOrdersPage({ payment: "refunded" }),
      /valid payment status/,
    );
    assert.equal(calls.length, 0);
  });

  it("rejects unknown order statuses before calling the API", async () => {
    const { apiClient, calls } = createApiMock({});
    const service = createAdminPortalService({ apiClient, authentication });

    await assert.rejects(
      service.listOrdersPage({ status: "LOST" }),
      /valid order status/,
    );
    assert.equal(calls.length, 0);
  });

  it("requests a page of customers with search", async () => {
    const { apiClient, calls } = createApiMock({
      "/customers": envelope([{ id: 2 }]),
    });
    const service = createAdminPortalService({ apiClient, authentication });

    const result = await service.listCustomersPage({ page: 2, search: "anu" });

    assert.equal(calls[0].path, "/customers?page=2&limit=20&search=anu");
    assert.deepEqual(result.items, [{ id: 2 }]);
  });

  it("keeps the legacy list methods unchanged (no query, array response)", async () => {
    const { apiClient, calls } = createApiMock({
      "/orders": [{ id: 1 }],
      "/customers": [{ id: 2 }],
    });
    const service = createAdminPortalService({ apiClient, authentication });

    assert.deepEqual(await service.listOrders(), [{ id: 1 }]);
    assert.deepEqual(await service.listCustomers(), [{ id: 2 }]);
    assert.deepEqual(
      calls.map((call) => call.path),
      ["/orders", "/customers"],
    );
  });
});

describe("product paginated lists", () => {
  it("validates each admin product in a page", async () => {
    const { apiClient, calls } = createApiMock({
      "/products/admin": envelope([{ id: 4, name: "Saree" }]),
    });
    const service = createAdminProductsService({ apiClient, authentication });

    const result = await service.listProductsPage({
      page: 1,
      limit: 12,
      category: "Sarees",
    });

    assert.equal(calls[0].path, "/products/admin?page=1&limit=12&category=Sarees");
    assert.equal(calls[0].options.auth.context, "admin");
    assert.deepEqual(result.items, [{ id: 4, name: "Saree" }]);
  });

  it("rejects a page containing an invalid admin product", async () => {
    const { apiClient } = createApiMock({
      "/products/admin": envelope([{ id: "bad" }]),
    });
    const service = createAdminProductsService({ apiClient, authentication });

    await assert.rejects(service.listProductsPage(), TypeError);
  });

  it("normalizes public catalog products in a page without auth", async () => {
    const { apiClient, calls } = createApiMock({
      "/products": envelope([{ id: "5", price: "1499.00" }], {
        total: 30,
        totalPages: 2,
      }),
    });
    const service = createCatalogService(apiClient);

    const result = await service.getProductsPage({ search: "silk" });

    assert.equal(calls[0].path, "/products?page=1&limit=20&search=silk");
    // Public read: no auth, and safe to retry while the backend wakes up.
    assert.deepEqual(calls[0].options, { retries: 8, retryBudgetMs: 75_000 });
    assert.equal(result.items[0].id, 5);
    assert.equal(result.items[0].price, 1499);
    assert.equal(result.totalPages, 2);
  });

  it("keeps getProducts on the legacy unpaginated endpoint", async () => {
    const { apiClient, calls } = createApiMock({ "/products": [{ id: 1 }] });
    const service = createCatalogService(apiClient);

    const products = await service.getProducts();

    assert.equal(calls[0].path, "/products");
    assert.equal(products[0].id, 1);
  });
});
