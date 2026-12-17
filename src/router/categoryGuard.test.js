import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMemoryHistory, createRouter } from "vue-router";
import { createStorefrontState } from "../services/storefrontState.js";
import { categoryGuard } from "./categoryGuard.js";

const page = { name: "Page" };

function router(service) {
  const state = createStorefrontState({ service });
  const r = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: page },
      { path: "/sarees", component: page, meta: { categorySlug: "sarees" } },
      { path: "/dresses", component: page, meta: { categorySlug: "dresses" } },
      { path: "/product/:id", component: page },
      { path: "/category-unavailable/:slug", name: "CategoryUnavailable", component: page },
    ],
  });
  r.beforeEach((to) => categoryGuard(to, state, { waitMs: 50 }));
  return { r, state };
}

describe("category visibility guard", () => {
  it("shows the unavailable page for a hidden category only", async () => {
    let calls = 0;
    const { r, state } = router({
      publicCategories: async () => {
        calls++;
        return [{ slug: "dresses" }];
      },
    });
    await r.push("/sarees");
    assert.equal(r.currentRoute.value.name, "CategoryUnavailable");
    assert.equal(r.currentRoute.value.params.slug, "sarees");
    await r.push("/dresses");
    assert.equal(r.currentRoute.value.path, "/dresses");
    await r.push("/product/7");
    assert.equal(r.currentRoute.value.path, "/product/7");
    assert.equal(calls, 1, "categories are loaded once");
    assert.equal(state.firstCategoryPath(), "/dresses");
  });

  it("keeps every category visible when the API cannot be reached", async () => {
    const { r, state } = router({
      publicCategories: async () => {
        throw new Error("offline");
      },
    });
    await r.push("/sarees");
    assert.equal(r.currentRoute.value.path, "/sarees");
    assert.equal(state.isCategoryShown("kids-wear"), true);
  });

  it("does not wait for a slow API", async () => {
    const { r } = router({ publicCategories: () => new Promise(() => {}) });
    const started = Date.now();
    await r.push("/sarees");
    assert.equal(r.currentRoute.value.path, "/sarees");
    assert.ok(Date.now() - started < 1000);
  });
});
