import { SetMetadata } from '@nestjs/common';
import type { Permission } from '../permissions';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Requires every listed permission (checked on the server by RolesGuard).
 * Use together with @Roles('ADMIN') on staff-only routes.
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
