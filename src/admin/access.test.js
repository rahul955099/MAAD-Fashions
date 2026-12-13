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
        user("PRODUCT_MANAGER", ["dashboard.view", "products.view", "products.create", "products.update", "products.delete", "categories.manage", "inventory.manage"]),
      ),
    );
    assert.deepEqual(nav, ["Dashboard", "Products", "Inventory", "Categories", "My Profile"]);
  });

  it("shows Store Settings only to the Super Admin and Reports only with reports.view", () => {
    const admin = user("ADMIN", Object.values(PERMISSIONS).filter((p) => !["admin.manage", "system_settings.manage", "super_admin.manage", "audit.view"].includes(p)));
    const adminNav = labels(visibleNavigation(admin));
    assert.equal(adminNav.includes("Store Settings"), false);
    assert.equal(adminNav.includes("Reports"), true);
    assert.equal(adminNav.includes("Inventory"), true);

    const superNav = labels(visibleNavigation(user("SUPER_ADMIN", Object.values(PERMISSIONS))));
    assert.equal(superNav.includes("Store Settings"), true);

    const orders = labels(visibleNavigation(user("ORDER_MANAGER", ["dashboard.view", "orders.view"])));
    for (const hidden of ["Inventory", "Categories", "Reports", "Store Settings"]) {
      assert.equal(orders.includes(hidden), false, hidden);
    }
    const reports = labels(visibleNavigation(user("REPORTS_MANAGER", ["dashboard.view", "reports.view", "finance.view"])));
    assert.deepEqual(reports, ["Dashboard", "Reports", "My Profile"]);
  });

  it("never shows team or audit pages without the Super Admin permissions", () => {
    const admin = user("ADMIN", [
      "dashboard.view",
      "finance.view",
      "products.view",
      "orders.view",
      "orders.update",
      "customers.view",
      "support.manage",
      "content.manage",
      "reports.view",
    ]);
    const nav = labels(visibleNavigation(admin));
    for (const hidden of ["Admin Management", "Roles & Permissions", "Activity Logs", "Login History", "Store Settings"]) {
      assert.equal(nav.includes(hidden), false, hidden);
    }
  });

  it("refuses customers and unknown roles", () => {
    assert.equal(canAccess(user("CUSTOMER", ["dashboard.view"]), null), false);
    assert.equal(canAccess(user("HACKER", ["admin.manage"]), "admin.manage"), false);
    assert.equal(canAccess(null, null), false);
  });

  it("shows a default ADMIN (dashboard.view only) nothing but the dashboard and profile", () => {
    const admin = user("ADMIN", ["dashboard.view"]);
    assert.deepEqual(labels(visibleNavigation(admin)), ["Dashboard", "My Profile"]);
    for (const permission of Object.values(PERMISSIONS).filter((p) => p !== "dashboard.view")) {
      assert.equal(canAccess(admin, permission), false, permission);
    }
    assert.equal(homePathFor(admin), "/admin/dashboard");
  });

  it("opens exactly the modules the owner granted to an ADMIN", () => {
    const admin = user("ADMIN", ["dashboard.view", "orders.view"]);
    assert.deepEqual(labels(visibleNavigation(admin)), ["Dashboard", "Orders", "Custom Orders", "My Profile"]);
    assert.equal(canAccess(admin, "products.view"), false);
    assert.equal(canAccess(admin, "admin.manage"), false);
  });

  it("sends the Super Admin to the dashboard first, with every module visible", () => {
    const superAdmin = user("SUPER_ADMIN", Object.values(PERMISSIONS));
    assert.equal(homePathFor(superAdmin), "/admin/dashboard");
    for (const item of ADMIN_NAVIGATION.flatMap((s) => s.items)) {
      assert.equal(canAccess(superAdmin, item.permission), true, item.to);
    }
  });

  it("gives a customer no admin page, even with permissions in the stored profile", () => {
    // A tampered profile cannot turn a customer into staff: the role decides.
    const customer = user("CUSTOMER", Object.values(PERMISSIONS));
    assert.deepEqual(visibleNavigation(customer), []);
    for (const item of ADMIN_NAVIGATION.flatMap((s) => s.items)) {
      assert.equal(canAccess(customer, item.permission), false, item.to);
    }
    assert.equal(canAccess(customer, Object.values(PERMISSIONS)), false);
  });

  it("sends a user without the dashboard permission to their first page", () => {
    assert.equal(homePathFor(user("ORDER_MANAGER", ["orders.view"])), "/admin/orders");
    assert.equal(homePathFor(user("MARKETING_MANAGER", [])), "/admin/profile");
  });
});
