import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  lastAdminPath,
  lastStorefrontPath,
  rememberAdminPath,
  rememberStorefrontPath,
} from "./workspaceSwitch.js";

function memory() {
  const values = new Map();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, String(v)),
  };
}

describe("storefront / admin workspace switching", () => {
  it("returns to the last storefront page, defaulting to home", () => {
    const storage = memory();
    assert.equal(lastStorefrontPath({ storage }), "/");
    assert.equal(rememberStorefrontPath("/sarees?sort=new", { storage }), true);
    assert.equal(lastStorefrontPath({ storage }), "/sarees?sort=new");
  });

  it("never remembers admin, login or external addresses as storefront pages", () => {
    const storage = memory();
    for (const bad of ["/admin", "/admin/team", "/login?redirect=/x", "//evil.example", "https://evil.example", "/\\evil", null]) {
      assert.equal(rememberStorefrontPath(bad, { storage }), false, String(bad));
    }
    assert.equal(lastStorefrontPath({ storage }), "/");
  });

  it("returns to the last admin page, defaulting to /admin", () => {
    const storage = memory();
    assert.equal(lastAdminPath({ storage }), "/admin");
    rememberAdminPath("/admin/orders?status=PENDING", { storage });
    assert.equal(lastAdminPath({ storage }), "/admin/orders?status=PENDING");
  });

  it("ignores the access-denied page, one-time setup pages and non-admin paths", () => {
    const storage = memory();
    for (const bad of ["/admin/forbidden?from=/admin/team", "/admin/accept-invitation", "/admin/super-admin-setup", "/account", "//admin/x"]) {
      assert.equal(rememberAdminPath(bad, { storage }), false, bad);
    }
    assert.equal(lastAdminPath({ storage }), "/admin");
  });

  it("works without browser storage", () => {
    assert.equal(lastStorefrontPath({ storage: null }), "/");
    assert.equal(rememberAdminPath("/admin/orders", { storage: null }), true);
    assert.equal(lastAdminPath({ storage: null }), "/admin");
  });
});
