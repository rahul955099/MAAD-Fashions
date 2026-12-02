import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api.js";
import {
  buildCustomOrderPayload,
  createCustomOrdersService,
} from "./customOrders.js";

const authentication = {
  restoreSession: async () => ({ status: "authenticated", hasToken: true }),
  isAuthenticated: () => true,
  getToken: () => "customer-token",
};

function requestForm(overrides = {}) {
  return {
    name: "Customer Name",
    phone: "+91 9876543210",
    productId: 14,
    productName: "Evening Dress",
    productCategory: "Frock",
    productPrice: 1200,
    dressType: "Frock",
    fabric: "Cotton",
    color: "Wine",
    requirements: "Sleeve and length measurements are included here.",
    ...overrides,
  };
}

function createApiMock(handlers = {}) {
  const calls = [];
  async function invoke(method, path, body, options) {
    calls.push({ method, path, body, options });
    const handler = handlers[method];
    if (handler instanceof Error) throw handler;
    return typeof handler === "function" ? handler() : handler;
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

describe("custom orders service", () => {
  it("maps only persisted backend fields and preserves measurements in supported JSON", () => {
    const payload = buildCustomOrderPayload(requestForm());

    assert.deepEqual(Object.keys(payload).sort(), [
      "color",
      "description",
      "dressType",
      "fabric",
      "measurements",
    ]);
    assert.match(payload.description, /Customer name: Customer Name/);
    assert.match(payload.description, /Contact phone: \+91 9876543210/);
    assert.match(payload.description, /Selected design: Evening Dress/);
    assert.match(payload.description, /Displayed design price: 1200.00/);
    assert.deepEqual(payload.measurements, {
      notes: "Sleeve and length measurements are included here.",
    });
    assert.equal(payload.color, "Wine");
  });

  it("rejects missing or oversized required form values before calling the API", () => {
    const { apiClient, calls } = createApiMock({ POST: { id: 21 } });
    const service = createCustomOrdersService({
      apiClient,
      authentication,
    });

    assert.throws(
      () => service.createCustomOrder(requestForm({ requirements: " " })),
      /are required/,
    );
    assert.throws(
      () => service.createCustomOrder(requestForm({ fabric: "x".repeat(101) })),
      /Fabric must be 100 characters/,
    );
    assert.equal(calls.length, 0);
  });

  it("submits a custom order with explicit customer auth and reports API failures", async () => {
    const response = {
      id: 21,
      orderNumber: "CUSTOM-0123456789AB",
      status: "PENDING",
    };
    const { apiClient, calls } = createApiMock({ POST: response });
    const service = createCustomOrdersService({ apiClient, authentication });

    assert.deepEqual(await service.createCustomOrder(requestForm()), response);
    assert.equal(calls[0].path, "/custom-orders");
    assert.equal(calls[0].options.auth.context, "customer");
    assert.equal(calls[0].options.auth.token, "customer-token");

    const failing = createCustomOrdersService({
      apiClient: createApiMock({
        POST: new ApiError(400, "Invalid custom order details."),
      }).apiClient,
      authentication,
    });
    await assert.rejects(
      failing.createCustomOrder(requestForm()),
      (error) => error instanceof ApiError && error.status === 400,
    );
  });

  it("coalesces exact duplicate submissions without sharing a different request", async () => {
    const pendingResponse = deferred();
    let requestCount = 0;
    const service = createCustomOrdersService({
      apiClient: createApiMock({
        POST: () => {
          requestCount += 1;
          return pendingResponse.promise;
        },
      }).apiClient,
      authentication,
    });

    const first = service.createCustomOrder(requestForm());
    const duplicate = service.createCustomOrder(requestForm());
    assert.throws(
      () =>
        service.createCustomOrder(
          requestForm({ requirements: "A different custom request." }),
        ),
      /Another custom order submission is already in progress/,
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requestCount, 1);
    pendingResponse.resolve({
      id: 21,
      orderNumber: "CUSTOM-0123456789AB",
      status: "PENDING",
    });
    await Promise.all([first, duplicate]);
  });

  it("lists only the actual customer custom-order endpoint results", async () => {
    const listed = [{ id: 9, status: "REVIEWING", measurements: null }];
    const { apiClient, calls } = createApiMock({ GET: listed });
    const service = createCustomOrdersService({ apiClient, authentication });

    assert.deepEqual(await service.getMyCustomOrders(), listed);
    assert.equal(calls[0].path, "/custom-orders/my-orders");
    assert.equal(calls[0].options.auth.context, "customer");
  });
});
