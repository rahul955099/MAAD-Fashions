import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAllowedMediaUrl } from "./mediaUrl.js";
import { buildQuotePayload, createOrdersService } from "./orders.js";
import { buildProfileUpdate, createProfileService } from "./profile.js";

const UUID = "3f2b8c1e-9a4d-4b7e-8c21-5d6e7f8a9b0c";

const authentication = {
  restoreCalls: 0,
  restoreSession: async (_context, options) => {
    if (options?.force) authentication.restoreCalls += 1;
    return { status: "authenticated", hasToken: true };
  },
  isAuthenticated: () => true,
  getToken: () => "customer-token",
};

function createApiMock(response) {
  const calls = [];
  const record = (method) => async (path, ...rest) => {
    calls.push({ method, path, rest });
    if (response instanceof Error) throw response;
    return typeof response === "function" ? response(path) : response;
  };
  return {
    calls,
    apiClient: {
      get: record("GET"),
      post: record("POST"),
      patch: record("PATCH"),
      delete: record("DELETE"),
    },
  };
}

describe("frontend media URL rule", () => {
  it("accepts HTTPS everywhere and local uploads only with a local API", () => {
    const local = `http://localhost:3000/uploads/products/${UUID}.png`;
    assert.equal(isAllowedMediaUrl("https://cdn.example/x.png"), true);
    assert.equal(
      isAllowedMediaUrl(local, { apiBaseUrl: "http://127.0.0.1:3000" }),
      true,
    );
    assert.equal(
      isAllowedMediaUrl(local, { apiBaseUrl: "https://api.maad.example" }),
      false,
    );
  });

  it("rejects other HTTP URLs and unexpected upload paths", () => {
    const options = { apiBaseUrl: "http://127.0.0.1:3000" };
    for (const value of [
      "http://example.com/x.png",
      "http://localhost:3000/uploads/products/evil.png",
      `http://localhost:3000/uploads/products/${UUID}.png?x=1`,
      `http://user:pw@localhost:3000/uploads/products/${UUID}.png`,
      "javascript:alert(1)",
    ]) {
      assert.equal(isAllowedMediaUrl(value, options), false, value);
    }
  });
});

describe("cart quote and customer cancellation", () => {
  it("sends only id, quantity and size to the quote endpoint", async () => {
    const quote = { items: [], subtotal: 10, total: 10, valid: true };
    const { apiClient, calls } = createApiMock(quote);
    const service = createOrdersService({ apiClient, authentication });

    assert.deepEqual(
      buildQuotePayload([{ id: 4, quantity: 2, size: " L ", price: 1 }]),
      { items: [{ id: 4, quantity: 2, size: "L" }] },
    );
    assert.deepEqual(
      await service.quoteCart([{ id: 4, quantity: 2, price: 1 }]),
      quote,
    );
    assert.equal(calls[0].path, "/orders/quote");
    assert.deepEqual(calls[0].rest[0], { items: [{ id: 4, quantity: 2 }] });
  });

  it("rejects malformed quote responses", async () => {
    const { apiClient } = createApiMock({ items: [] });
    const service = createOrdersService({ apiClient, authentication });
    await assert.rejects(service.quoteCart([{ id: 1, quantity: 1 }]), TypeError);
  });

  it("cancels an own order with customer authentication", async () => {
    const { apiClient, calls } = createApiMock({ id: 9, status: "CANCELLED" });
    const service = createOrdersService({ apiClient, authentication });

    const order = await service.cancelMyOrder(9);
    assert.equal(order.status, "CANCELLED");
    assert.equal(calls[0].method, "PATCH");
    assert.equal(calls[0].path, "/orders/my-orders/9/cancel");
    assert.equal(calls[0].rest[1].auth.context, "customer");
    await assert.rejects(service.cancelMyOrder("x"), TypeError);
  });
});

describe("profile updates", () => {
  it("validates and sends only name and phone", async () => {
    assert.deepEqual(
      buildProfileUpdate({ name: " Anu ", phone: "", role: "ADMIN" }),
      { name: "Anu", phone: "" },
    );
    assert.throws(() => buildProfileUpdate({ name: "" }), /Name/);
    assert.throws(
      () => buildProfileUpdate({ name: "A", phone: "abc" }),
      /phone/,
    );

    const { apiClient, calls } = createApiMock({ id: 3, name: "Anu" });
    const service = createProfileService({ apiClient, authentication });
    const before = authentication.restoreCalls;
    await service.updateProfile({ name: "Anu", phone: "9876543210", role: "ADMIN" });

    assert.equal(calls[0].path, "/auth/me");
    assert.deepEqual(calls[0].rest[0], { name: "Anu", phone: "9876543210" });
    assert.equal(authentication.restoreCalls, before + 1);
  });
});
