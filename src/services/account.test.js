import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAddressPayload,
  deliveryContactErrors,
  createAccountService,
  readResetToken,
  validateNewPassword,
} from "./account.js";
import { buildCreateOrderPayload, createIdempotencyKey } from "./orders.js";
import { createCatalogService } from "./catalog.js";

const address = {
  label: " Home ",
  fullName: " Asha Rao ",
  phone: "9876543210",
  address: "12 Temple Street",
  city: "Hyderabad",
  state: "Telangana",
  postalCode: "500001",
};

function fakeAuth(token = "customer-token") {
  const replaced = [];
  return {
    replaced,
    restoreSession: async () => ({ status: "authenticated", hasToken: true }),
    isAuthenticated: () => true,
    getToken: () => token,
    replaceToken: (context, value) => replaced.push([context, value]),
  };
}

function recordingApi(response = {}) {
  const calls = [];
  const record = (method) => async (path, bodyOrOptions, maybeOptions) => {
    calls.push({ method, path, body: method === "get" || method === "delete" ? undefined : bodyOrOptions, options: method === "get" || method === "delete" ? bodyOrOptions : maybeOptions });
    return typeof response === "function" ? response(method, path) : response;
  };
  return {
    calls,
    get: record("get"),
    post: record("post"),
    patch: record("patch"),
    delete: record("delete"),
  };
}

describe("account: saved addresses", () => {
  it("trims and validates an address before it is sent", () => {
    assert.deepEqual(buildAddressPayload({ ...address, isDefault: true }), {
      label: "Home",
      fullName: "Asha Rao",
      phone: "9876543210",
      address: "12 Temple Street",
      city: "Hyderabad",
      state: "Telangana",
      postalCode: "500001",
      isDefault: true,
    });
    assert.throws(() => buildAddressPayload({ ...address, postalCode: "050001" }), /PIN/);
    assert.throws(() => buildAddressPayload({ ...address, phone: "12345" }), /mobile/);
    assert.throws(() => buildAddressPayload({ ...address, city: " " }), /City/);
  });

  it("never sends a user id and uses the customer session", async () => {
    const apiClient = recordingApi({ id: 1 });
    const service = createAccountService({ apiClient, authentication: fakeAuth() });
    await service.createAddress({ ...address, userId: 99 });
    const [call] = apiClient.calls;
    assert.equal(call.path, "/account/addresses");
    assert.equal(call.body.userId, undefined);
    assert.deepEqual(call.options, { auth: { context: "customer", token: "customer-token" } });
  });
});

describe("checkout delivery contact", () => {
  it("uses the saved-address rules for phone and PIN code", () => {
    assert.deepEqual(deliveryContactErrors({ phone: "9876543210", pincode: "500001" }), {
      phone: "",
      pincode: "",
    });
    assert.deepEqual(deliveryContactErrors({ phone: " +91 9876543210 ", pincode: " 500001 " }), {
      phone: "",
      pincode: "",
    });
    for (const phone of ["abc", "1234567890", "98765"]) {
      assert.match(deliveryContactErrors({ phone, pincode: "500001" }).phone, /mobile/);
    }
    for (const pincode of ["12", "012345", "50000A"]) {
      assert.match(deliveryContactErrors({ phone: "9876543210", pincode }).pincode, /PIN/);
    }
  });

  it("leaves empty fields to the required-field check", () => {
    assert.deepEqual(deliveryContactErrors({}), { phone: "", pincode: "" });
  });
});

describe("account: passwords", () => {
  it("validates new passwords like the API", () => {
    assert.match(validateNewPassword("short"), /8 to 72/);
    assert.match(validateNewPassword("alllowercase1"), /uppercase/);
    assert.match(validateNewPassword("Valid1Pass", "Other1Pass"), /do not match/);
    assert.equal(validateNewPassword("Valid1Pass", "Valid1Pass"), "");
  });

  it("keeps the session alive with the token issued after a password change", async () => {
    const auth = fakeAuth();
    const apiClient = recordingApi({ message: "ok", accessToken: "new-token" });
    await createAccountService({ apiClient, authentication: auth }).changePassword(
      "Old1Password",
      "New1Password",
    );
    assert.deepEqual(auth.replaced, [["customer", "new-token"]]);
  });

  it("reads only a well-formed reset token from the link fragment", () => {
    const token = "a".repeat(64);
    assert.equal(readResetToken(`#token=${token}`), token);
    assert.equal(readResetToken("#token=abc"), "");
    assert.equal(readResetToken(""), "");
  });

  it("refuses malformed reset tokens before calling the API", async () => {
    const apiClient = recordingApi({});
    const service = createAccountService({ apiClient, authentication: fakeAuth() });
    await assert.rejects(service.resetPassword("bad", "New1Password"), /invalid/);
    assert.equal(apiClient.calls.length, 0);
    await service.resetPassword("b".repeat(64), "New1Password");
    assert.equal(apiClient.calls[0].path, "/auth/reset-password");
  });
});

describe("checkout idempotency key", () => {
  const customer = {
    name: "Asha",
    email: "asha@example.test",
    phone: "9876543210",
    address: "12 Temple Street",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
  };

  it("creates keys the API accepts and sends them with the order", () => {
    const key = createIdempotencyKey();
    assert.match(key, /^[A-Za-z0-9_-]{16,64}$/);
    assert.notEqual(key, createIdempotencyKey());
    const payload = buildCreateOrderPayload(customer, [{ id: 1, quantity: 1 }], {
      idempotencyKey: key,
    });
    assert.equal(payload.idempotencyKey, key);
    assert.equal(payload.items[0].price, undefined);
  });

  it("refuses malformed keys", () => {
    assert.throws(
      () => buildCreateOrderPayload(customer, [{ id: 1, quantity: 1 }], { idempotencyKey: "x" }),
      /checkout reference/,
    );
  });
});

describe("catalog search query", () => {
  it("passes search, category and sort to the products endpoint", async () => {
    const apiClient = recordingApi({ items: [], page: 1, limit: 6, total: 0, totalPages: 0 });
    await createCatalogService(apiClient).getProductsPage({
      page: 1,
      limit: 6,
      search: "పట్టు",
      sort: "price_asc",
    });
    const url = new URL(`http://x${apiClient.calls[0].path}`);
    assert.equal(url.pathname, "/products");
    assert.equal(url.searchParams.get("search"), "పట్టు");
    assert.equal(url.searchParams.get("sort"), "price_asc");
  });
});
