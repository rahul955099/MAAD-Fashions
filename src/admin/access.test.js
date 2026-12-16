import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ADMIN_NAVIGATION,
  OPERATIONAL_PERMISSIONS,
  OWNER_ONLY_PERMISSIONS,
  PERMISSIONS,
  ROLE_INFO,
  STAFF_ROLES,
  canAccess,
  homePathFor,
  isStaffRole,
  roleLabel,
  visibleNavigation,
} from "./access.js";

const user = (role, permissions) => ({ id: 1, role, permissions });
const labels = (nav) => nav.flatMap((section) => section.items.map((i) => i.label));
const owner = () => user("SUPER_ADMIN", Object.values(PERMISSIONS));
// What the server returns for every ADMIN (see backend permissions.ts).
const admin = () => user("ADMIN", [...OPERATIONAL_PERMISSIONS]);
const OWNER_PAGES = ["Admin Team", "Activity Logs", "Login History", "Store Settings"];

describe("admin access rules", () => {
  it("has exactly two staff roles: Owner and Admin", () => {
    assert.deepEqual([...STAFF_ROLES], ["SUPER_ADMIN", "ADMIN"]);
    assert.deepEqual(Object.keys(ROLE_INFO).sort(), ["ADMIN", "SUPER_ADMIN"]);
    assert.equal(roleLabel("SUPER_ADMIN"), "Owner");
    assert.equal(roleLabel("ADMIN"), "Admin");
    assert.equal(ROLE_INFO.SUPER_ADMIN.badge, "OWNER");
    assert.equal(ROLE_INFO.ADMIN.badge, "ADMIN");
    for (const retired of ["PRODUCT_MANAGER", "ORDER_MANAGER", "CUSTOMER_SUPPORT", "MARKETING_MANAGER", "REPORTS_MANAGER"]) {
      assert.equal(isStaffRole(retired), false, retired);
    }
  });

  it("splits permissions into operational and owner-only", () => {
    assert.deepEqual([...OWNER_ONLY_PERMISSIONS].sort(), ["admin.manage", "audit.view", "super_admin.manage", "system_settings.manage"]);
    assert.equal(OPERATIONAL_PERMISSIONS.length + OWNER_ONLY_PERMISSIONS.length, Object.values(PERMISSIONS).length);
  });

  it("shows the owner every module", () => {
    const all = ADMIN_NAVIGATION.flatMap((s) => s.items.map((i) => i.label));
    assert.deepEqual(labels(visibleNavigation(owner())), all);
    for (const item of ADMIN_NAVIGATION.flatMap((s) => s.items)) {
      assert.equal(canAccess(owner(), item.permission), true, item.to);
    }
    assert.equal(homePathFor(owner()), "/admin/dashboard");
  });

  it("shows every admin all operational modules and no owner page", () => {
    const nav = labels(visibleNavigation(admin()));
    assert.deepEqual(nav, [
      "Dashboard",
      "Products",
      "Categories",
      "Inventory",
      "Orders",
      "Custom Orders",
      "Customers",
      "Messages",
      "Storefront Content",
      "Style Stories",
      "Reports",
      "My Profile",
    ]);
    for (const hidden of OWNER_PAGES) assert.equal(nav.includes(hidden), false, hidden);
    assert.equal(homePathFor(admin()), "/admin/dashboard");
  });

  it("has no Roles & Permissions page any more", () => {
    const all = ADMIN_NAVIGATION.flatMap((s) => s.items);
    assert.equal(all.some((i) => i.to === "/admin/roles" || /Roles/.test(i.label)), false);
    const ownerSection = ADMIN_NAVIGATION.find((s) => s.section === "Owner");
    assert.deepEqual(ownerSection.items.map((i) => i.label), OWNER_PAGES);
  });

  it("refuses customers and unknown roles", () => {
    assert.equal(canAccess(user("CUSTOMER", ["dashboard.view"]), null), false);
    assert.equal(canAccess(user("HACKER", ["admin.manage"]), "admin.manage"), false);
    assert.equal(canAccess(user("PRODUCT_MANAGER", ["products.view"]), "products.view"), false);
    assert.equal(canAccess(null, null), false);
  });

  it("gives a customer no admin page, even with permissions in the stored profile", () => {
    // A tampered profile cannot turn a customer into staff: the role decides.
    const customer = user("CUSTOMER", Object.values(PERMISSIONS));
    assert.deepEqual(visibleNavigation(customer), []);
    for (const item of ADMIN_NAVIGATION.flatMap((s) => s.items)) {
      assert.equal(canAccess(customer, item.permission), false, item.to);
    }
  });

  it("follows the server's permissions, not the role name alone", () => {
    // If the server ever returned fewer permissions, the UI hides those pages
    // (the server refuses them anyway).
    const partial = user("ADMIN", ["orders.view"]);
    assert.equal(canAccess(partial, "products.view"), false);
    assert.equal(homePathFor(partial), "/admin/orders");
    assert.equal(homePathFor(user("ADMIN", [])), "/admin/profile");
  });
});
