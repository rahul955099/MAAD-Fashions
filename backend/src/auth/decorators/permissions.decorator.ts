import { SetMetadata } from '@nestjs/common';
import type { Permission } from '../permissions';

export const PERMISSIONS_KEY = 'permissions';
export const ANY_PERMISSIONS_KEY = 'anyPermissions';

/**
 * Requires every listed permission (checked on the server by RolesGuard).
 * Use together with @Roles('ADMIN') on staff-only routes.
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/**
 * Requires at least one of the listed permissions, e.g. a media upload used
 * both while creating and while editing a product. Combined with
 * @RequirePermissions, both conditions must hold.
 */
export const RequireAnyPermission = (...permissions: Permission[]) =>
  SetMetadata(ANY_PERMISSIONS_KEY, permissions);
