import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ADMIN_NAVIGATION,
  PERMISSION_INFO,
  PERMISSIONS,
  canAccess,
  homePathFor,
  visibleNavigation,
} from "./access.js";

const user = (role, permissions) => ({ id: 1, role, permissions });
const labels = (nav) => nav.flatMap((section) => section.items.map((i) => i.label));

describe("admin access rules", () => {
  it("describes every backend permission", () => {
    for (const permission of Object.values(PERMISSIONS)) {
      assert.ok(PERMISSION_INFO[permission], permission);
    }
  });

  it("shows the Super Admin every module", () => {
    const superAdmin = user("SUPER_ADMIN", Object.values(PERMISSIONS));
    const all = ADMIN_NAVIGATION.flatMap((s) => s.items.map((i) => i.label));
    assert.deepEqual(labels(visibleNavigation(superAdmin)), all);
  });

  it("limits a Product Manager to products", () => {
    const nav = labels(
      visibleNavigation(
        user("PRODUCT_MANAGER", ["dashboard.view", "products.manage", "inventory.manage"]),
      ),
    );
    assert.deepEqual(nav, ["Dashboard", "Products", "My Profile"]);
  });

  it("never shows team or audit pages without the Super Admin permissions", () => {
    const admin = user("ADMIN", [
      "dashboard.view",
      "finance.view",
      "products.manage",
      "orders.view",
      "orders.manage",
      "customers.view",
      "support.manage",
      "content.manage",
      "reports.view",
    ]);
    const nav = labels(visibleNavigation(admin));
    for (const hidden of ["Admin Team", "Roles & Permissions", "Activity Logs", "Login History"]) {
      assert.equal(nav.includes(hidden), false, hidden);
    }
  });

  it("refuses customers and unknown roles", () => {
    assert.equal(canAccess(user("CUSTOMER", ["dashboard.view"]), null), false);
    assert.equal(canAccess(user("HACKER", ["team.manage"]), "team.manage"), false);
    assert.equal(canAccess(null, null), false);
  });

  it("sends a user without the dashboard permission to their first page", () => {
    assert.equal(homePathFor(user("ORDER_MANAGER", ["orders.view"])), "/admin/orders");
    assert.equal(homePathFor(user("MARKETING_MANAGER", [])), "/admin/profile");
  });
});
