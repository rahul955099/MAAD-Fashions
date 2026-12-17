import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, createApiClient } from "./api.js";
import { createAuthService } from "./auth.js";
import { buildCreateOrderPayload, createOrdersService } from "./orders.js";

const authenticatedCustomer = {
  restoreSession: async () => ({ status: "authenticated", hasToken: true }),
  isAuthenticated: () => true,
  getToken: () => "customer-token",
};

const customerDetails = {
  name: "Customer Name",
  email: " CUSTOMER@EXAMPLE.TEST ",
  phone: "+91 9876543210",
  address: "12 Example Road",
  city: "Hyderabad",
  state: "Telangana",
  pincode: "500001",
};

const orderItem = { id: 17, quantity: 2, size: "M", price: 99 };

function createdOrder() {
  return {
    id: 31,
    orderNumber: "MAAD-ABCD12345678",
    status: "PENDING",
    totalAmount: "1998.00",
    createdAt: "2026-12-01T10:00:00.000Z",
    shippingName: "Customer Name",
    shippingEmail: "customer@example.test",
    shippingPhone: "+91 9876543210",
    address: "12 Example Road",
    city: "Hyderabad",
    state: "Telangana",
    postalCode: "500001",
    items: [{ id: 52, productId: 17, quantity: 2, price: "999.00" }],
    payment: { method: "COD", status: "PENDING", amount: "1998.00" },
  };
}

function createApiMock(handlers = {}) {
  const calls = [];

  async function invoke(method, path, body, options) {
    const call = { method, path, body, options };
    calls.push(call);
    const handler = handlers[method];
    if (handler instanceof Error) throw handler;
    return typeof handler === "function" ? handler(call) : handler;
  }

  return {
    calls,
    apiClient: {
      get: (path, options) => invoke("GET", path, undefined, options),
      post: (path, body, options) => invoke("POST", path, body, options),
    },
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 403 ? "Forbidden" : "Request failed",
    text: async () => JSON.stringify(body),
  };
}

describe("orders service", () => {
  it("builds the exact COD order DTO, keeps the selected size and omits client prices", () => {
    assert.deepEqual(buildCreateOrderPayload(customerDetails, [orderItem]), {
      customer: {
        name: "Customer Name",
        email: "customer@example.test",
        phone: "+91 9876543210",
        address: "12 Example Road",
        city: "Hyderabad",
        state: "Telangana",
        pincode: "500001",
      },
      items: [{ id: 17, quantity: 2, size: "M" }],
      paymentMethod: "COD",
    });
  });

  it("rejects invalid customer fields, product IDs, and quantities before requests", () => {
    const { apiClient, calls } = createApiMock({ POST: createdOrder() });
    const service = createOrdersService({
      apiClient,
      authentication: authenticatedCustomer,
    });

    assert.throws(
      () =>
        service.createOrder({ ...customerDetails, email: "not-an-email" }, [
          orderItem,
        ]),
      /valid email/,
    );
    assert.throws(
      () =>
        service.createOrder(customerDetails, [{ id: "fixture-1", quantity: 1 }]),
      /invalid product ID/,
    );
    assert.throws(
      () => service.createOrder(customerDetails, [{ id: 17, quantity: 100 }]),
      /from 1 to 99/,
    );
    assert.equal(calls.length, 0);
  });

  it("creates a confirmed COD order with explicit customer authentication", async () => {
    const order = createdOrder();
    const { apiClient, calls } = createApiMock({ POST: order });
    const service = createOrdersService({
      apiClient,
      authentication: authenticatedCustomer,
    });

    assert.deepEqual(await service.createOrder(customerDetails, [orderItem]), order);
    assert.equal(calls[0].path, "/orders");
    assert.deepEqual(calls[0].body.items, [{ id: 17, quantity: 2, size: "M" }]);
    assert.equal("price" in calls[0].body.items[0], false);
    assert.equal(calls[0].body.paymentMethod, "COD");
    assert.equal(calls[0].options.auth.context, "customer");
    assert.equal(calls[0].options.auth.token, "customer-token");
  });

  it("does not claim order success when the COD response is incomplete", async () => {
    const { apiClient } = createApiMock({ POST: { id: 31 } });
    const service = createOrdersService({
      apiClient,
      authentication: authenticatedCustomer,
    });
    await assert.rejects(
      service.createOrder(customerDetails, [orderItem]),
      /did not confirm a valid COD order/,
    );
  });

  it("coalesces duplicate order submissions while one request is pending", async () => {
    const pendingResponse = deferred();
    let markSubmitted;
    const submitted = new Promise((resolve) => {
      markSubmitted = resolve;
    });
    const { apiClient, calls } = createApiMock({
      POST: () => {
        markSubmitted();
        return pendingResponse.promise;
      },
    });
    const service = createOrdersService({
      apiClient,
      authentication: authenticatedCustomer,
    });

    const first = service.createOrder(customerDetails, [orderItem]);
    const duplicate = service.createOrder(customerDetails, [orderItem]);
    await submitted;
    assert.equal(calls.length, 1);
    pendingResponse.resolve(createdOrder());
    await Promise.all([first, duplicate]);
  });

  it("lists actual customer orders, including empty history and optional fields", async () => {
    const order = { id: 8, status: "PENDING", totalAmount: "90.00" };
    const { apiClient, calls } = createApiMock({ GET: [order] });
    const service = createOrdersService({
      apiClient,
      authentication: authenticatedCustomer,
    });

    assert.deepEqual(await service.getMyOrders(), [order]);
    assert.equal(calls[0].path, "/orders/my-orders");
    assert.equal(calls[0].options.auth.context, "customer");
    assert.equal(calls[0].options.auth.token, "customer-token");

    const emptyService = createOrdersService({
      apiClient: createApiMock({ GET: [] }).apiClient,
      authentication: authenticatedCustomer,
    });
    assert.deepEqual(await emptyService.getMyOrders(), []);
  });

  it("preserves API and network errors without retrying", async () => {
    let requestCount = 0;
    const service = createOrdersService({
      apiClient: createApiMock({
        POST: () => {
          requestCount += 1;
          throw new ApiError(400, "Insufficient stock.");
        },
      }).apiClient,
      authentication: authenticatedCustomer,
    });
    await assert.rejects(
      service.createOrder(customerDetails, [orderItem]),
      (error) => error instanceof ApiError && error.status === 400,
    );
    assert.equal(requestCount, 1);

    const storage = memoryStorage({
      accessToken: "customer-token",
      user: JSON.stringify({ id: 7, role: "CUSTOMER" }),
    });
    const auth = createAuthService({
      apiClient: createApiClient({
        baseUrl: "https://api.example.test",
        fetchImpl: async (url) =>
          url.endsWith("/auth/me")
            ? jsonResponse(200, {
                id: 7,
                name: "Customer Name",
                email: "customer@example.test",
                role: "CUSTOMER",
              })
            : jsonResponse(403, { message: "Order access denied." }),
      }),
      localStorage: storage,
      sessionStorage: memoryStorage(),
      eventTarget: null,
    });
    await auth.restoreSession("admin").catch(() => {});
    await assert.rejects(
      createOrdersService({
        apiClient: createApiClient({
          baseUrl: "https://api.example.test",
          fetchImpl: async (url) =>
            url.endsWith("/auth/me")
              ? jsonResponse(200, {
                  id: 7,
                  name: "Customer Name",
                  email: "customer@example.test",
                  role: "CUSTOMER",
                })
              : jsonResponse(403, { message: "Order access denied." }),
        }),
        authentication: auth,
      }).getMyOrders(),
      (error) => error instanceof ApiError && error.status === 403,
    );
    assert.equal(auth.state.customer.status, "authenticated");
    assert.equal(auth.state.admin.status, "anonymous");
  });
});
