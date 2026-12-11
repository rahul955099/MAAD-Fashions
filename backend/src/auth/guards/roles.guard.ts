import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { isStaffRole } from '../permissions';

// A staff route that declares no specific permission is open only to the
// Super Admin (safe by default: ADMIN holds only explicitly granted
// permissions, like every other team role).
const FULL_ADMIN_ROLES = new Set(['SUPER_ADMIN']);

/**
 * @Roles('ADMIN')         -> any active staff member, subject to permissions
 * @Roles('SUPER_ADMIN')   -> the Super Admin only
 * @RequirePermissions(..) -> the staff member must hold every permission
 *
 * A staff route without @RequirePermissions is limited to SUPER_ADMIN,
 * so newly added endpoints are never silently opened to narrower roles.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    const requiredRoles =
      this.reflector.getAllAndOverride<string[]>(ROLES_KEY, targets) ?? [];
    const requiredPermissions =
      this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, targets) ??
      [];

    if (requiredRoles.length === 0 && requiredPermissions.length === 0) {
      return true;
    }

    const user = context
      .switchToHttp()
      .getRequest<{ user?: { role?: string; permissions?: string[] } }>().user;
    const role = user?.role ?? '';
    const permissions = user?.permissions ?? [];

    const forbidden = () =>
      new ForbiddenException(
        'You do not have permission to access this resource',
      );

    if (requiredRoles.includes('SUPER_ADMIN') && role !== 'SUPER_ADMIN') {
      throw forbidden();
    }

    if (requiredRoles.includes('ADMIN')) {
      if (!isStaffRole(role)) {
        throw forbidden();
      }
      if (requiredPermissions.length === 0 && !FULL_ADMIN_ROLES.has(role)) {
        throw forbidden();
      }
    } else if (
      requiredRoles.length > 0 &&
      !requiredRoles.includes('SUPER_ADMIN') &&
      !requiredRoles.includes(role)
    ) {
      throw forbidden();
    }

    if (
      requiredPermissions.length > 0 &&
      !requiredPermissions.every((permission) =>
        permissions.includes(permission),
      )
    ) {
      throw forbidden();
    }

    return true;
  }
}
