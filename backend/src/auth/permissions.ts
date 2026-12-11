// Role-based access control for MAAD Fashions staff.
//
// Every protected API checks permissions on the server (see RolesGuard);
// hiding a button in the frontend is never relied on for security.

export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard.view',
  FINANCE_VIEW: 'finance.view',
  PRODUCTS_MANAGE: 'products.manage',
  INVENTORY_MANAGE: 'inventory.manage',
  ORDERS_VIEW: 'orders.view',
  ORDERS_MANAGE: 'orders.manage',
  CUSTOMERS_VIEW: 'customers.view',
  SUPPORT_MANAGE: 'support.manage',
  CONTENT_MANAGE: 'content.manage',
  REPORTS_VIEW: 'reports.view',
  // Super Admin only - can never be granted to anyone else.
  TEAM_MANAGE: 'team.manage',
  SETTINGS_MANAGE: 'settings.manage',
  AUDIT_VIEW: 'audit.view',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] =
  Object.values(PERMISSIONS);

export const SUPER_ADMIN_ONLY_PERMISSIONS: readonly Permission[] = [
  PERMISSIONS.TEAM_MANAGE,
  PERMISSIONS.SETTINGS_MANAGE,
  PERMISSIONS.AUDIT_VIEW,
];

/** Permissions the Super Admin may grant individually to a team member. */
export const GRANTABLE_PERMISSIONS: readonly Permission[] =
  ALL_PERMISSIONS.filter(
    (permission) => !SUPER_ADMIN_ONLY_PERMISSIONS.includes(permission),
  );

export const STAFF_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'PRODUCT_MANAGER',
  'ORDER_MANAGER',
  'CUSTOMER_SUPPORT',
  'MARKETING_MANAGER',
  'REPORTS_MANAGER',
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];
export type UserRoleName = StaffRole | 'CUSTOMER';

/** Roles the Super Admin can assign to team members (never SUPER_ADMIN). */
export const ASSIGNABLE_TEAM_ROLES: readonly StaffRole[] = STAFF_ROLES.filter(
  (role) => role !== 'SUPER_ADMIN',
);

const P = PERMISSIONS;

export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  // Explicit-grant role: only the dashboard by default. The Super Admin adds
  // every other permission individually (never the Super Admin-only ones).
  ADMIN: [P.DASHBOARD_VIEW],
  PRODUCT_MANAGER: [P.DASHBOARD_VIEW, P.PRODUCTS_MANAGE, P.INVENTORY_MANAGE],
  ORDER_MANAGER: [
    P.DASHBOARD_VIEW,
    P.ORDERS_VIEW,
    P.ORDERS_MANAGE,
    P.CUSTOMERS_VIEW,
  ],
  CUSTOMER_SUPPORT: [
    P.DASHBOARD_VIEW,
    P.CUSTOMERS_VIEW,
    P.ORDERS_VIEW,
    P.SUPPORT_MANAGE,
  ],
  MARKETING_MANAGER: [P.DASHBOARD_VIEW, P.CONTENT_MANAGE],
  REPORTS_MANAGER: [P.DASHBOARD_VIEW, P.REPORTS_VIEW, P.FINANCE_VIEW],
};

export function isStaffRole(role: unknown): role is StaffRole {
  return (
    typeof role === 'string' &&
    (STAFF_ROLES as readonly string[]).includes(role)
  );
}

/** Role defaults plus individually granted permissions (never Super Admin-only ones). */
export function effectivePermissions(
  role: string,
  extra: readonly string[] = [],
): Permission[] {
  if (!isStaffRole(role)) {
    return [];
  }
  if (role === 'SUPER_ADMIN') {
    return [...ALL_PERMISSIONS];
  }

  const granted = new Set<Permission>(ROLE_PERMISSIONS[role]);
  for (const permission of extra) {
    if ((GRANTABLE_PERMISSIONS as readonly string[]).includes(permission)) {
      granted.add(permission as Permission);
    }
  }
  return [...granted];
}

/** Validates a list of permissions the Super Admin wants to grant. */
export function normalizeGrantedPermissions(values: unknown): Permission[] {
  if (!Array.isArray(values)) {
    return [];
  }
  const unique = new Set<Permission>();
  for (const value of values) {
    if (
      typeof value !== 'string' ||
      !(GRANTABLE_PERMISSIONS as readonly string[]).includes(value)
    ) {
      throw new Error(`Permission "${String(value)}" cannot be granted.`);
    }
    unique.add(value as Permission);
  }
  return [...unique];
}
