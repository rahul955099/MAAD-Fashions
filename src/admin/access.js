// Admin access rules for the UI. These mirror the backend's
// backend/src/auth/permissions.ts exactly. Hiding a link here is only a
// convenience: every admin API is protected by the backend guards, and the
// signed-in user's permissions always come from the server (/auth/me).

export const PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: "dashboard.view",
  FINANCE_VIEW: "finance.view",
  PRODUCTS_VIEW: "products.view",
  PRODUCTS_CREATE: "products.create",
  PRODUCTS_UPDATE: "products.update",
  PRODUCTS_DELETE: "products.delete",
  CATEGORIES_MANAGE: "categories.manage",
  INVENTORY_MANAGE: "inventory.manage",
  ORDERS_VIEW: "orders.view",
  ORDERS_UPDATE: "orders.update",
  CUSTOMERS_VIEW: "customers.view",
  SUPPORT_MANAGE: "support.manage",
  CONTENT_MANAGE: "content.manage",
  REPORTS_VIEW: "reports.view",
  ADMIN_MANAGE: "admin.manage",
  SYSTEM_SETTINGS_MANAGE: "system_settings.manage",
  SUPER_ADMIN_MANAGE: "super_admin.manage",
  AUDIT_VIEW: "audit.view",
});

/** Owner-only permissions: no ADMIN ever holds these. */
export const OWNER_ONLY_PERMISSIONS = Object.freeze([
  PERMISSIONS.ADMIN_MANAGE,
  PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
  PERMISSIONS.SUPER_ADMIN_MANAGE,
  PERMISSIONS.AUDIT_VIEW,
]);

/** Every ADMIN holds exactly these: all store operations. */
export const OPERATIONAL_PERMISSIONS = Object.freeze(
  Object.values(PERMISSIONS).filter((p) => !OWNER_ONLY_PERMISSIONS.includes(p)),
);

/**
 * Two staff roles only. SUPER_ADMIN is the one store owner; every ADMIN has
 * the same full operational access. There are no other roles and no
 * per-person permissions.
 */
export const STAFF_ROLES = Object.freeze(["SUPER_ADMIN", "ADMIN"]);

export const ROLE_INFO = Object.freeze({
  SUPER_ADMIN: {
    label: "Owner",
    badge: "OWNER",
    description:
      "The store owner. Everything an admin can do, plus the Admin Team, ownership transfer, store settings, activity logs and login history.",
  },
  ADMIN: {
    label: "Admin",
    badge: "ADMIN",
    description:
      "Full access to every store operation: dashboard and reports, products and media, categories, inventory, orders, custom orders, customers, messages and store content.",
  },
});

export function isStaffRole(role) {
  return typeof role === "string" && STAFF_ROLES.includes(role);
}

export function roleLabel(role) {
  return ROLE_INFO[role]?.label ?? String(role || "Unknown");
}

export function hasPermission(user, permission) {
  return (
    Boolean(user) &&
    isStaffRole(user.role) &&
    Array.isArray(user.permissions) &&
    user.permissions.includes(permission)
  );
}

/** True when the user holds every permission the route requires. */
export function canAccess(user, required) {
  if (!user || !isStaffRole(user.role)) {
    return false;
  }
  const list = Array.isArray(required) ? required : required ? [required] : [];
  return list.every((permission) => hasPermission(user, permission));
}

const P = PERMISSIONS;

export const ADMIN_NAVIGATION = Object.freeze([
  {
    section: "Overview",
    items: [
      { label: "Dashboard", to: "/admin/dashboard", icon: "⌂", permission: P.DASHBOARD_VIEW },
    ],
  },
  {
    section: "Catalogue",
    items: [
      { label: "Products", to: "/admin/products", icon: "◇", permission: P.PRODUCTS_VIEW },
      { label: "Categories", to: "/admin/categories", icon: "▦", permission: P.CATEGORIES_MANAGE },
      { label: "Inventory", to: "/admin/inventory", icon: "▥", permission: P.INVENTORY_MANAGE },
    ],
  },
  {
    section: "Sales",
    items: [
      { label: "Orders", to: "/admin/orders", icon: "▣", permission: P.ORDERS_VIEW },
      { label: "Custom Orders", to: "/admin/custom-orders", icon: "✎", permission: P.ORDERS_VIEW },
      { label: "Customers", to: "/admin/customers", icon: "♙", permission: P.CUSTOMERS_VIEW },
      { label: "Messages", to: "/admin/contact-messages", icon: "✉", permission: P.SUPPORT_MANAGE },
    ],
  },
  {
    section: "Content",
    items: [
      { label: "Storefront Content", to: "/admin/storefront", icon: "▤", permission: P.CONTENT_MANAGE },
      { label: "Style Stories", to: "/admin/style-stories", icon: "✦", permission: P.CONTENT_MANAGE },
    ],
  },
  {
    section: "Insights",
    items: [
      { label: "Reports", to: "/admin/reports", icon: "▧", permission: P.REPORTS_VIEW },
    ],
  },
  {
    // Every item here needs an owner-only permission, which no ADMIN holds
    // (the server checks again on every request).
    section: "Owner",
    items: [
      { label: "Admin Team", to: "/admin/team", icon: "◎", permission: P.ADMIN_MANAGE },
      { label: "Activity Logs", to: "/admin/activity-logs", icon: "≡", permission: P.AUDIT_VIEW },
      { label: "Login History", to: "/admin/login-history", icon: "⟲", permission: P.AUDIT_VIEW },
      { label: "Store Settings", to: "/admin/settings", icon: "⚙", permission: P.SYSTEM_SETTINGS_MANAGE },
    ],
  },
  {
    section: "Account",
    items: [{ label: "My Profile", to: "/admin/profile", icon: "☺", permission: null }],
  },
]);

/** Navigation sections filtered to what the signed-in user may open. */
export function visibleNavigation(user) {
  return ADMIN_NAVIGATION.map((section) => ({
    section: section.section,
    items: section.items.filter((item) => canAccess(user, item.permission)),
  })).filter((section) => section.items.length > 0);
}

/** First page the user may open (used after login and on 403). */
export function homePathFor(user) {
  return visibleNavigation(user)[0]?.items[0]?.to ?? "/admin/profile";
}
