import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMemoryHistory, createRouter } from "vue-router";
import { POLICIES } from "../content/policies.js";
import {
  SITE_NAME,
  createPolicyRoutes,
  pageTitle,
  scrollBehavior,
} from "./siteRoutes.js";

const policyPage = { name: "PolicyPage" };
const notFound = { name: "NotFound" };

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: {} },
      ...createPolicyRoutes(policyPage),
      { path: "/:pathMatch(.*)*", name: "NotFound", component: notFound },
    ],
  });
}

describe("policy routes", () => {
  it("serves each policy at its own address with its own title", async () => {
    const expected = {
      "/shipping-policy": "Shipping Policy",
      "/returns-policy": "Returns & Exchange Policy",
      "/privacy-policy": "Privacy Policy",
      "/terms-and-conditions": "Terms & Conditions",
    };
    for (const [path, title] of Object.entries(expected)) {
      // A fresh router per path is what a direct visit or refresh does.
      const router = createTestRouter();
      await router.push(path);
      const route = router.currentRoute.value;
      assert.equal(route.matched[0].components.default, policyPage, path);
      assert.equal(route.meta.title, title);
      assert.equal(pageTitle(route), `${title} | ${SITE_NAME}`);
      assert.ok(POLICIES.some((policy) => policy.slug === route.meta.policySlug));
    }
  });

  it("does not match unknown policy-like addresses", async () => {
    const router = createTestRouter();
    await router.push("/refund-policy");
    assert.equal(router.currentRoute.value.name, "NotFound");
  });
});

describe("page titles and scrolling", () => {
  it("falls back to the site name", () => {
    assert.equal(pageTitle({ meta: {} }), SITE_NAME);
    assert.equal(pageTitle(undefined), SITE_NAME);
    assert.equal(pageTitle({ meta: { title: "  " } }), SITE_NAME);
  });

  it("restores, follows anchors, or starts a new page at the top", () => {
    const saved = { left: 0, top: 420 };
    assert.equal(scrollBehavior({ path: "/a" }, { path: "/b" }, saved), saved);
    assert.deepEqual(scrollBehavior({ path: "/", hash: "#style-stories" }, { path: "/x" }), {
      el: "#style-stories",
      top: 96,
      behavior: "smooth",
    });
    assert.deepEqual(scrollBehavior({ path: "/privacy-policy" }, { path: "/" }), { top: 0 });
    assert.equal(scrollBehavior({ path: "/sarees" }, { path: "/sarees" }), false);
  });
});
