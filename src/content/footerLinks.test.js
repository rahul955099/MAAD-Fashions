import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { POLICIES } from "./policies.js";
import {
  FOOTER_LINK_GROUPS,
  showsCustomerChrome,
  visibleFooterGroups,
} from "./footerLinks.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// Every literal route path in the real router, plus the policy routes.
const routerSource = read("../router/index.js");
const routePaths = new Set([
  ...[...routerSource.matchAll(/path:\s*"([^"]+)"/g)].map((match) => match[1]),
  ...POLICIES.map((policy) => policy.path),
]);

const allLinks = FOOTER_LINK_GROUPS.flatMap((group) => group.links);

describe("global footer links", () => {
  it("points every link at a real route (no placeholder '/' or '#')", () => {
    for (const link of allLinks) {
      const [path, hash] = link.to.split("#");
      assert.ok(routePaths.has(path), `${link.label} -> ${link.to}`);
      if (path === "/") assert.ok(hash, `${link.label} must not be a bare "/" placeholder`);
      assert.notEqual(link.to, "#");
    }
    assert.ok(routerSource.includes("createPolicyRoutes(PolicyPage)"));
  });

  it("includes shipping, returns, privacy, terms, contact and about", () => {
    const targets = allLinks.map((link) => link.to);
    for (const path of [
      "/shipping-policy",
      "/returns-policy",
      "/privacy-policy",
      "/terms-and-conditions",
      "/contact",
      "/about",
    ]) {
      assert.ok(targets.includes(path), path);
    }
  });

  it("links Style Stories to the home page section that exists", () => {
    assert.ok(allLinks.some((link) => link.to === "/#style-stories"));
    assert.match(read("../pages/Home.vue"), /id="style-stories"/);
  });

  it("leaves out hidden categories but keeps the other links", () => {
    const groups = visibleFooterGroups((slug) => slug !== "sarees");
    const labels = groups.flatMap((group) => group.links.map((link) => link.label));
    assert.ok(!labels.includes("Sarees"));
    assert.ok(labels.includes("Dresses"));
    assert.ok(labels.includes("Privacy Policy"));
    const none = visibleFooterGroups(() => false);
    assert.deepEqual(none.map((group) => group.heading), ["MAAD", "Help"]);
  });
});

describe("footer placement", () => {
  it("is shown on customer pages and hidden on admin pages", () => {
    for (const path of ["/", "/cart", "/checkout", "/product/4", "/privacy-policy", "/account"]) {
      assert.equal(showsCustomerChrome(path), true, path);
    }
    for (const path of ["/admin", "/admin/dashboard", "/admin/products", "/admin/team"]) {
      assert.equal(showsCustomerChrome(path), false, path);
    }
  });

  it("renders once, from the shared layout only (no duplicate on Home)", () => {
    const app = read("../App.vue");
    assert.match(app, /<SiteFooter v-if="!isAdminPage" \/>/);
    assert.doesNotMatch(read("../pages/Home.vue"), /<footer/);
    const footer = read("../components/SiteFooter.vue");
    assert.doesNotMatch(footer, /href="#"|to="\/"/);
  });
});
