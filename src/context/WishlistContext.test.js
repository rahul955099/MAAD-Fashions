import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

// Minimal localStorage for Node.
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const { createWishlist, fromServerItem } = await import("./WishlistContext.js");

function serverList(ids) {
  return {
    items: ids.map((id) => ({
      productId: id,
      available: id !== 99,
      product: { id, name: `P${id}`, price: "100.00", category: "Dresses", stock: 3, image: null },
    })),
  };
}

function fakeAuth(state) {
  return {
    state: { customer: state },
    getToken: () => state.token,
  };
}

function fakeApi(handler) {
  const calls = [];
  const call = (method) => async (path, body, options) => {
    calls.push({ method, path, body, options });
    return handler(method, path, body);
  };
  return { calls, get: call("get"), post: call("post"), delete: call("delete") };
}

describe("wishlist", () => {
  beforeEach(() => store.clear());

  it("keeps a guest list on this device", async () => {
    const auth = fakeAuth({ token: null, status: "anonymous" });
    const api = fakeApi(() => {
      throw new Error("no API calls for guests");
    });
    const wishlist = createWishlist({ apiClient: api, authentication: auth });
    await wishlist.sync();
    await wishlist.addToWishlist({ id: 5, name: "Saree", price: 10 });
    assert.equal(wishlist.isInWishlist(5), true);
    assert.equal(JSON.parse(store.get("maad_wishlist")).length, 1);
    assert.equal(api.calls.length, 0);
  });

  it("merges the device list into the account at sign-in and clears the device copy", async () => {
    store.set("maad_wishlist", JSON.stringify([{ id: 7 }, { id: 8 }]));
    const state = { token: "t1", status: "cached" };
    const api = fakeApi((method, path, body) => {
      assert.equal(path, "/wishlist/merge");
      return serverList(body.productIds);
    });
    const wishlist = createWishlist({ apiClient: api, authentication: fakeAuth(state) });
    await wishlist.sync();

    assert.deepEqual(api.calls[0].body, { productIds: [7, 8] });
    assert.deepEqual(api.calls[0].options, { auth: { context: "customer", token: "t1" } });
    assert.equal(wishlist.state.mode, "account");
    assert.deepEqual(wishlist.wishlistItems.value.map((i) => i.id), [7, 8]);
    assert.equal(store.get("maad_wishlist"), "[]");
  });

  it("saves changes to the account and restores the list if the API fails", async () => {
    const state = { token: "t1", status: "authenticated" };
    let fail = false;
    const api = fakeApi((method, path) => {
      if (fail) throw new Error("Network down");
      if (method === "get") return serverList([1]);
      if (method === "post" && path === "/wishlist") return serverList([2, 1]);
      return serverList([]);
    });
    const wishlist = createWishlist({ apiClient: api, authentication: fakeAuth(state) });
    await wishlist.sync();
    await wishlist.addToWishlist({ id: 2, name: "Dress" });
    assert.deepEqual(wishlist.wishlistItems.value.map((i) => i.id), [2, 1]);

    fail = true;
    await wishlist.removeFromWishlist(2);
    assert.deepEqual(wishlist.wishlistItems.value.map((i) => i.id), [2, 1]);
    assert.match(wishlist.wishlistError.value, /Network down/);
  });

  it("removes the account list from the device at sign-out", async () => {
    const state = { token: "t1", status: "authenticated" };
    const api = fakeApi(() => serverList([3]));
    const wishlist = createWishlist({ apiClient: api, authentication: fakeAuth(state) });
    await wishlist.sync();
    assert.equal(wishlist.wishlistCount.value, 1);

    state.token = null;
    state.status = "anonymous";
    await wishlist.sync();
    assert.equal(wishlist.state.mode, "guest");
    assert.equal(wishlist.wishlistCount.value, 0);
  });

  it("marks hidden products as unavailable", () => {
    const [item] = serverList([99]).items;
    assert.equal(fromServerItem(item).available, false);
  });
});
