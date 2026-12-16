// Access control for MAAD Fashions staff.
//
// There are exactly two staff roles:
//   SUPER_ADMIN - the store owner (exactly one account, enforced by the
//                 database). Holds every permission.
//   ADMIN       - any number of administrators. Every ADMIN holds the same
//                 full set of operational permissions. There are no custom
//                 roles and no per-person permission grants.
//
// Routes still declare the permission they need (RolesGuard checks it on the
// server). That keeps owner-only routes - team management, ownership
// transfer, store settings and the audit history - closed to ADMIN even if a
// button is shown by mistake. Hiding a button is never relied on.

export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard.view',
  FINANCE_VIEW: 'finance.view',
  PRODUCTS_VIEW: 'products.view',
  PRODUCTS_CREATE: 'products.create',
  PRODUCTS_UPDATE: 'products.update',
  PRODUCTS_DELETE: 'products.delete',
  CATEGORIES_MANAGE: 'categories.manage',
  INVENTORY_MANAGE: 'inventory.manage',
  ORDERS_VIEW: 'orders.view',
  ORDERS_UPDATE: 'orders.update',
  CUSTOMERS_VIEW: 'customers.view',
  SUPPORT_MANAGE: 'support.manage',
  CONTENT_MANAGE: 'content.manage',
  REPORTS_VIEW: 'reports.view',
  // Owner (SUPER_ADMIN) only.
  ADMIN_MANAGE: 'admin.manage',
  SYSTEM_SETTINGS_MANAGE: 'system_settings.manage',
  SUPER_ADMIN_MANAGE: 'super_admin.manage',
  AUDIT_VIEW: 'audit.view',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] =
  Object.values(PERMISSIONS);

/** Held only by the owner. No ADMIN ever has these. */
export const OWNER_ONLY_PERMISSIONS: readonly Permission[] = [
  PERMISSIONS.ADMIN_MANAGE,
  PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
  PERMISSIONS.SUPER_ADMIN_MANAGE,
  PERMISSIONS.AUDIT_VIEW,
];

/** Every ADMIN holds exactly these: all store operations. */
export const OPERATIONAL_PERMISSIONS: readonly Permission[] =
  ALL_PERMISSIONS.filter(
    (permission) => !OWNER_ONLY_PERMISSIONS.includes(permission),
  );

export const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN'] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];
export type UserRoleName = StaffRole | 'CUSTOMER';

export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  ADMIN: OPERATIONAL_PERMISSIONS,
};

export function isStaffRole(role: unknown): role is StaffRole {
  return (
    typeof role === 'string' &&
    (STAFF_ROLES as readonly string[]).includes(role)
  );
}

/** The permissions a role holds. Customers and unknown roles hold none. */
export function effectivePermissions(role: string): Permission[] {
  return isStaffRole(role) ? [...ROLE_PERMISSIONS[role]] : [];
}
