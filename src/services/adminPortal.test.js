import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, ApiNetworkError } from "./api.js";
import {
  CUSTOM_ORDER_NEXT_STATUSES,
  CUSTOM_ORDER_STATUSES,
  createAdminPortalService,
  customOrderStatusChoices,
} from "./adminPortal.js";

const authentication = {
  restoreSession: async () => ({ status: "authenticated", hasToken: true }),
  isAuthenticated: () => true,
  getToken: () => "admin-token",
};

function createApiMock(handler = {}) {
  const calls = [];
  async function invoke(method, path, body, options) {
    const call = { method, path, body, options };
    calls.push(call);
    const response =
      handler[method]?.[path] ??
      handler[method] ??
      handler.default;
    if (response instanceof Error) throw response;
    return typeof response === "function" ? response(call) : response;
  }
  return {
    calls,
    apiClient: {
      get: (path, options) => invoke("GET", path, undefined, options),
      post: (path, body, options) => invoke("POST", path, body, options),
      patch: (path, body, options) => invoke("PATCH", path, body, options),
      delete: (path, options) => invoke("DELETE", path, undefined, options),
    },
  };
}

describe("admin portal service", () => {
  it("loads dashboard, orders, customers and contact messages with admin auth", async () => {
    const dashboard = {
      success: true,
      stats: { products: 4, orders: 3, customers: 2, totalSales: 2500, orderSummary: {} },
    };
    const { apiClient, calls } = createApiMock({
      GET: {
        "/admin/dashboard": dashboard,
        "/orders": [{ id: 1 }],
        "/customers": [{ id: 2, name: "Customer" }],
        "/contact": [{ id: 3, message: "Hello" }],
      },
    });
    const service = createAdminPortalService({ apiClient, authentication });

    assert.deepEqual(await service.getDashboard(), dashboard);
    assert.deepEqual(await service.listOrders(), [{ id: 1 }]);
    assert.deepEqual(await service.listCustomers(), [{ id: 2, name: "Customer" }]);
    assert.deepEqual(await service.listContacts(), [{ id: 3, message: "Hello" }]);
    assert.equal(calls.every((call) => call.options.auth.context === "admin"), true);
  });

  it("sends admin auth on body-less POST requests (suspend, reinvite)", async () => {
    const { apiClient, calls } = createApiMock({ default: { id: 4 } });
    const service = createAdminPortalService({ apiClient, authentication });

    await service.request("POST", "/admin/team/4/suspend");
    await service.request("DELETE", "/admin/team/4");
    await service.request("PATCH", "/admin/team/4", { role: "ORDER_MANAGER" });

    assert.deepEqual(
      calls.map((call) => [call.method, call.body, call.options?.auth?.token]),
      [
        ["POST", undefined, "admin-token"],
        ["DELETE", undefined, "admin-token"],
        ["PATCH", { role: "ORDER_MANAGER" }, "admin-token"],
      ],
    );
  });

  it("passes request options such as timeoutMs through, but never lets them replace admin auth", async () => {
    const { apiClient, calls } = createApiMock({ default: "csv" });
    const service = createAdminPortalService({ apiClient, authentication });

    await service.request("GET", "/admin/reports/export", undefined, { timeoutMs: 120_000 });
    await service.request("GET", "/admin/reports/export", undefined, {
      timeoutMs: 5_000,
      auth: { context: "customer", token: "other-token" },
    });
    await service.request("GET", "/admin/dashboard");

    assert.deepEqual(calls[0].options, {
      timeoutMs: 120_000,
      auth: { context: "admin", token: "admin-token" },
    });
    assert.deepEqual(calls[1].options.auth, { context: "admin", token: "admin-token" });
    assert.deepEqual(calls[2].options, { auth: { context: "admin", token: "admin-token" } });
  });

  it("loads and updates customer and order details", async () => {
    const { apiClient, calls } = createApiMock({
      GET: { "/customers/7": { id: 7, name: "Customer" } },
      PATCH: { "/orders/9/status": { id: 9, status: "SHIPPED" } },
    });
    const service = createAdminPortalService({ apiClient, authentication });

    assert.equal((await service.getCustomer(7)).id, 7);
    assert.equal((await service.updateOrderStatus(9, "SHIPPED")).status, "SHIPPED");
    assert.deepEqual(calls[1].body, { status: "SHIPPED" });
  });

  it("prevents duplicate order and custom-order status mutations", async () => {
    let orderRequests = 0;
    let customRequests = 0;
    const { apiClient } = createApiMock({
      PATCH: (call) => {
        if (call.path === "/orders/9/status") {
          orderRequests += 1;
          return { id: 9 };
        }
        customRequests += 1;
        return { id: 10 };
      },
    });
    const service = createAdminPortalService({ apiClient, authentication });

    const order1 = service.updateOrderStatus(9, "PROCESSING");
    const order2 = service.updateOrderStatus(9, "PROCESSING");
    const custom1 = service.updateCustomOrderStatus(10, "IN_PROGRESS");
    const custom2 = service.updateCustomOrderStatus(10, "IN_PROGRESS");
    await Promise.all([order1, order2, custom1, custom2]);
    assert.equal(orderRequests, 1);
    assert.equal(customRequests, 1);
  });

  it("handles custom order detail and status APIs", async () => {
    const { apiClient, calls } = createApiMock({
      GET: { "/custom-orders": [{ id: 10 }], "/custom-orders/10": { id: 10, status: "PENDING" } },
      PATCH: { "/custom-orders/10/status": { id: 10, status: "COMPLETED" } },
    });
    const service = createAdminPortalService({ apiClient, authentication });
    assert.deepEqual(await service.listCustomOrders(), [{ id: 10 }]);
    assert.equal((await service.getCustomOrder(10)).id, 10);
    assert.equal((await service.updateCustomOrderStatus(10, "COMPLETED")).status, "COMPLETED");
    assert.deepEqual(calls[2].body, { status: "COMPLETED" });
  });

  it("handles contact, Style Story, stall, carousel and large collection mutations", async () => {
    const { apiClient, calls } = createApiMock({
      DELETE: (call) => ({ success: true, path: call.path }),
      POST: (call) => ({ id: 20, success: true, path: call.path }),
      PATCH: (call) => ({ id: 20, success: true, path: call.path }),
      GET: {
        "/style-stories/admin/all": [{ id: 5, status: "PENDING" }],
        "/stalls": [{ id: 1, isActive: true }],
        "/carousel/admin": [{ id: 2, url: "https://example.test/a.png" }],
        "/large-collections/admin": [{ id: 3, title: "Collection" }],
      },
    });
    const service = createAdminPortalService({ apiClient, authentication });

    assert.equal((await service.listStyleStories())[0].id, 5);
    assert.equal((await service.listStalls())[0].id, 1);
    assert.equal((await service.listCarousel())[0].id, 2);
    assert.equal((await service.listLargeCollections())[0].id, 3);
    await service.deleteContact(3);
    await service.deleteStyleStory(5);
    await service.deleteStall(1);
    await service.deleteCarousel(2);
    await service.deleteLargeCollection(3);
    assert.equal(calls.filter((call) => call.method === "DELETE").length, 5);
  });

  it("uploads carousel and large collection multipart bodies without a manual Content-Type", async () => {
    const { apiClient, calls } = createApiMock({
      POST: (call) => ({ success: true, url: "https://example.test/upload.png", path: call.path }),
    });
    const service = createAdminPortalService({ apiClient, authentication });
    const file = new File(["image"], "carousel.png", { type: "image/png" });

    await service.uploadCarousel(file, { altText: "Carousel", sortOrder: 1, isActive: true });
    await service.uploadLargeCollection(file, { title: "Summer", sortOrder: 2, isActive: true });

    assert.equal(calls[0].body instanceof FormData, true);
    assert.equal(calls[0].body.get("file").name, "carousel.png");
    assert.equal(calls[0].body.get("isActive"), "true");
    assert.equal(calls[0].options.auth.context, "admin");
  });

  it("rejects invalid status and missing record ids before requests", async () => {
    const { apiClient, calls } = createApiMock();
    const service = createAdminPortalService({ apiClient, authentication });

    await assert.rejects(
      service.updateOrderStatus(0, "PENDING"),
      /positive integer/,
    );
    await assert.rejects(
      service.updateOrderStatus(4, "UNKNOWN"),
      /valid order status/,
    );
    await assert.rejects(
      service.updateCustomOrderStatus(4, "UNKNOWN"),
      /valid custom-order status/,
    );
    assert.equal(calls.length, 0);
  });

  it("preserves HTTP and network failures for UI error states", async () => {
    const unauthorized = new ApiError(401, "Session expired.");
    const forbidden = new ApiError(403, "Forbidden.");
    const network = new ApiNetworkError();
    for (const failure of [unauthorized, forbidden, network]) {
      const service = createAdminPortalService({
        apiClient: createApiMock({ GET: failure }).apiClient,
        authentication,
      });
      await assert.rejects(service.listOrders(), (error) => error === failure);
    }
  });

  it("requires a verified admin session", async () => {
    const service = createAdminPortalService({
      apiClient: createApiMock({ GET: [] }).apiClient,
      authentication: {
        restoreSession: async () => ({ status: "unavailable", hasToken: true }),
        isAuthenticated: () => false,
        getToken: () => "cached-token",
      },
    });
    await assert.rejects(
      service.listCustomers(),
      /could not be verified/,
    );
  });
});

describe("custom order status rules", () => {
  it("offers only the current status and the approved next steps", () => {
    assert.deepEqual(customOrderStatusChoices("PENDING"), [
      "PENDING",
      "REVIEWING",
      "CANCELLED",
    ]);
    assert.deepEqual(customOrderStatusChoices("accepted"), [
      "ACCEPTED",
      "IN_PROGRESS",
      "CANCELLED",
    ]);
  });

  it("keeps Completed and Cancelled final", () => {
    assert.deepEqual(customOrderStatusChoices("COMPLETED"), ["COMPLETED"]);
    assert.deepEqual(customOrderStatusChoices("CANCELLED"), ["CANCELLED"]);
  });

  it("covers every status and only known targets", () => {
    assert.deepEqual(
      Object.keys(CUSTOM_ORDER_NEXT_STATUSES).sort(),
      [...CUSTOM_ORDER_STATUSES].sort(),
    );
    for (const next of Object.values(CUSTOM_ORDER_NEXT_STATUSES)) {
      for (const status of next) assert.ok(CUSTOM_ORDER_STATUSES.includes(status));
    }
  });

  it("returns nothing for an unknown status", () => {
    assert.deepEqual(customOrderStatusChoices("SHIPPED"), []);
  });
});
