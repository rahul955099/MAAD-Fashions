import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, ApiNetworkError } from "./api.js";
import { createContactService } from "./contact.js";

function createApiMock(handler) {
  const calls = [];
  return {
    calls,
    apiClient: {
      post: async (path, body, options) => {
        calls.push({ path, body, options });
        if (handler instanceof Error) throw handler;
        return typeof handler === "function" ? handler() : handler;
      },
    },
  };
}

function validForm(overrides = {}) {
  return {
    name: "  Customer Name ",
    email: " CUSTOMER@EXAMPLE.TEST ",
    message: "  Please contact me about a dress. ",
    ...overrides,
  };
}

describe("contact service", () => {
  it("submits only the supported normalized contact fields without auth", async () => {
    const response = {
      id: 12,
      name: "Customer Name",
      email: "customer@example.test",
      message: "Please contact me about a dress.",
    };
    const { apiClient, calls } = createApiMock(response);
    const service = createContactService(apiClient);

    assert.deepEqual(await service.submit(validForm()), response);
    assert.deepEqual(calls, [
      {
        path: "/contact",
        body: {
          name: "Customer Name",
          email: "customer@example.test",
          message: "Please contact me about a dress.",
        },
        options: undefined,
      },
    ]);
  });

  it("rejects invalid fields before network access", () => {
    const { apiClient, calls } = createApiMock({ id: 12 });
    const service = createContactService(apiClient);

    assert.throws(
      () => service.submit(validForm({ email: "invalid" })),
      /valid email/,
    );
    assert.throws(
      () => service.submit(validForm({ message: " " })),
      /Message is required/,
    );
    assert.equal(calls.length, 0);
  });

  it("preserves API and network errors without treating them as success", async () => {
    for (const failure of [
      new ApiError(500, "Contact service unavailable."),
      new ApiNetworkError(),
    ]) {
      const { apiClient } = createApiMock(failure);
      await assert.rejects(
        createContactService(apiClient).submit(validForm()),
        (error) => error === failure,
      );
    }
  });

  it("coalesces identical pending submissions", async () => {
    let resolveResponse;
    let requestCount = 0;
    const responsePending = new Promise((resolve) => {
      resolveResponse = resolve;
    });
    const { apiClient } = createApiMock(() => {
      requestCount += 1;
      return responsePending;
    });
    const service = createContactService(apiClient);

    const first = service.submit(validForm());
    const duplicate = service.submit(validForm());
    await Promise.resolve();
    assert.equal(requestCount, 1);
    resolveResponse({ id: 12 });
    await Promise.all([first, duplicate]);
  });
});
