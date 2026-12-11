// Admin access rules for the UI. These mirror the backend's
// backend/src/auth/permissions.ts exactly. Hiding a link here is only a
// convenience: every admin API is protected by the backend guards, and the
// signed-in user's permissions always come from the server (/auth/me).

export const PERMISSIONS = Object.freeze({
  DASHBOARD_VIEW: "dashboard.view",
  FINANCE_VIEW: "finance.view",
  PRODUCTS_MANAGE: "products.manage",
  INVENTORY_MANAGE: "inventory.manage",
  ORDERS_VIEW: "orders.view",
  ORDERS_MANAGE: "orders.manage",
  CUSTOMERS_VIEW: "customers.view",
  SUPPORT_MANAGE: "support.manage",
  CONTENT_MANAGE: "content.manage",
  REPORTS_VIEW: "reports.view",
  TEAM_MANAGE: "team.manage",
  SETTINGS_MANAGE: "settings.manage",
  AUDIT_VIEW: "audit.view",
});

/** Super Admin-only permissions: the backend never lets anyone grant these. */
export const SUPER_ADMIN_ONLY_PERMISSIONS = Object.freeze([
  PERMISSIONS.TEAM_MANAGE,
  PERMISSIONS.SETTINGS_MANAGE,
  PERMISSIONS.AUDIT_VIEW,
]);

export const PERMISSION_INFO = Object.freeze({
  "dashboard.view": {
    group: "Dashboard",
    label: "View dashboard",
    description: "Open the admin overview for the areas they can access.",
  },
  "finance.view": {
    group: "Finance",
    label: "View revenue",
    description: "See revenue, order value and money columns in reports.",
  },
  "products.manage": {
    group: "Catalogue",
    label: "Manage products",
    description: "Create, edit, publish and delete products, images and videos; edit categories.",
  },
  "inventory.manage": {
    group: "Catalogue",
    label: "Manage inventory",
    description: "See stock levels, add or remove stock with a reason, and view stock history.",
  },
  "orders.view": {
    group: "Orders",
    label: "View orders",
    description: "See orders and custom-order requests.",
  },
  "orders.manage": {
    group: "Orders",
    label: "Update orders",
    description: "Change order and custom-order status.",
  },
  "customers.view": {
    group: "Customers",
    label: "View customers",
    description: "See customer accounts and their order history.",
  },
  "support.manage": {
    group: "Support",
    label: "Handle messages",
    description: "Read and delete contact-form messages.",
  },
  "content.manage": {
    group: "Content",
    label: "Manage content",
    description: "Carousel, collections, stalls and style-story moderation.",
  },
  "reports.view": {
    group: "Reports",
    label: "View reports",
    description: "Open sales and order reports and export them as CSV.",
  },
  "team.manage": {
    group: "Super Admin",
    label: "Manage team",
    description: "Invite, change, suspend and remove admin team members.",
  },
  "settings.manage": {
    group: "Super Admin",
    label: "Manage settings",
    description: "Change store profile, contact details, hours and order acceptance.",
  },
  "audit.view": {
    group: "Super Admin",
    label: "View audit history",
    description: "See the full activity log and login history.",
  },
});

export const STAFF_ROLES = Object.freeze([
  "SUPER_ADMIN",
  "ADMIN",
  "PRODUCT_MANAGER",
  "ORDER_MANAGER",
  "CUSTOMER_SUPPORT",
  "MARKETING_MANAGER",
  "REPORTS_MANAGER",
]);

export const ROLE_INFO = Object.freeze({
  SUPER_ADMIN: {
    label: "Super Admin",
    description: "The store owner. Full control, including the team.",
  },
  ADMIN: {
    label: "Administrator",
    description: "Dashboard only, plus the permissions you grant explicitly.",
  },
  PRODUCT_MANAGER: {
    label: "Product Manager",
    description: "Catalogue, product media and stock.",
  },
  ORDER_MANAGER: {
    label: "Order Manager",
    description: "Processes orders and custom orders.",
  },
  CUSTOMER_SUPPORT: {
    label: "Customer Support",
    description: "Helps customers and answers messages.",
  },
  MARKETING_MANAGER: {
    label: "Marketing Manager",
    description: "Homepage content and style stories.",
  },
  REPORTS_MANAGER: {
    label: "Reports Manager",
    description: "Sales figures and reports.",
  },
});

export function isStaffRole(role) {
  return typeof role === "string" && STAFF_ROLES.includes(role);
}

export function roleLabel(role) {
  return ROLE_INFO[role]?.label ?? String(role || "Unknown");
}

export function permissionLabel(permission) {
  return PERMISSION_INFO[permission]?.label ?? permission;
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
    section: "Store",
    items: [
      { label: "Products", to: "/admin/products", icon: "◇", permission: P.PRODUCTS_MANAGE },
      { label: "Inventory", to: "/admin/inventory", icon: "▥", permission: P.INVENTORY_MANAGE },
      { label: "Categories", to: "/admin/categories", icon: "▦", permission: P.PRODUCTS_MANAGE },
      { label: "Orders", to: "/admin/orders", icon: "▣", permission: P.ORDERS_VIEW },
      { label: "Custom Orders", to: "/admin/custom-orders", icon: "✎", permission: P.ORDERS_VIEW },
      { label: "Customers", to: "/admin/customers", icon: "♙", permission: P.CUSTOMERS_VIEW },
      { label: "Messages", to: "/admin/contact-messages", icon: "✉", permission: P.SUPPORT_MANAGE },
    ],
  },
  {
    section: "Content",
    items: [
      { label: "Storefront", to: "/admin/storefront", icon: "▤", permission: P.CONTENT_MANAGE },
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
    section: "Super Admin",
    items: [
      { label: "Store Settings", to: "/admin/settings", icon: "⚙", permission: P.SETTINGS_MANAGE },
      { label: "Admin Team", to: "/admin/team", icon: "◎", permission: P.TEAM_MANAGE },
      { label: "Roles & Permissions", to: "/admin/roles", icon: "⚿", permission: P.TEAM_MANAGE },
      { label: "Activity Logs", to: "/admin/activity-logs", icon: "≡", permission: P.AUDIT_VIEW },
      { label: "Login History", to: "/admin/login-history", icon: "⟲", permission: P.AUDIT_VIEW },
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
