import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';

import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import {
  GRANTABLE_PERMISSIONS,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  effectivePermissions,
} from '../permissions';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let metadata: Record<string, unknown>;

  beforeEach(async () => {
    metadata = {};
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => metadata[key]),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [RolesGuard, { provide: Reflector, useValue: reflector }],
    }).compile();

    guard = module.get<RolesGuard>(RolesGuard);
  });

  function asUser(role: string, extra: string[] = []) {
    const request = {
      headers: {},
      user: { role, permissions: effectivePermissions(role, extra) },
    };
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({}),
        getNext: () => undefined,
      }),
    } as ExecutionContext;
  }

  const allows = (role: string, extra?: string[]) =>
    guard.canActivate(asUser(role, extra));
  const forbids = (role: string, extra?: string[]) =>
    expect(() => guard.canActivate(asUser(role, extra))).toThrow(
      ForbiddenException,
    );

  it('allows requests when no roles or permissions are required', () => {
    expect(allows('CUSTOMER')).toBe(true);
  });

  it('keeps unannotated staff routes for the Super Admin only (safe by default)', () => {
    metadata[ROLES_KEY] = ['ADMIN'];
    expect(allows('SUPER_ADMIN')).toBe(true);
    // ADMIN holds only explicitly granted permissions, even with every grant.
    forbids('ADMIN');
    forbids('ADMIN', [...GRANTABLE_PERMISSIONS]);
    forbids('PRODUCT_MANAGER');
    forbids('ORDER_MANAGER');
    forbids('CUSTOMER');
  });

  it('opens permission-annotated routes only to roles holding the permission', () => {
    metadata[ROLES_KEY] = ['ADMIN'];
    metadata[PERMISSIONS_KEY] = [PERMISSIONS.PRODUCTS_UPDATE];
    expect(allows('PRODUCT_MANAGER')).toBe(true);
    // ADMIN without an explicit grant is refused; with the grant it is allowed.
    forbids('ADMIN');
    expect(allows('ADMIN', [PERMISSIONS.PRODUCTS_UPDATE])).toBe(true);
    forbids('ORDER_MANAGER');
    forbids('CUSTOMER_SUPPORT');
    forbids('CUSTOMER');
    // An individually granted permission opens the route.
    expect(allows('ORDER_MANAGER', [PERMISSIONS.PRODUCTS_UPDATE])).toBe(true);
  });

  it('reserves team, settings and audit permissions for the Super Admin', () => {
    metadata[ROLES_KEY] = ['ADMIN'];
    for (const permission of [
      PERMISSIONS.ADMIN_MANAGE,
      PERMISSIONS.SYSTEM_SETTINGS_MANAGE,
      PERMISSIONS.AUDIT_VIEW,
    ]) {
      metadata[PERMISSIONS_KEY] = [permission];
      expect(allows('SUPER_ADMIN')).toBe(true);
      forbids('ADMIN');
      // Even an attempted grant has no effect.
      forbids('ADMIN', [permission]);
      forbids('CUSTOMER_SUPPORT', [permission]);
    }
  });

  it('keeps financial data away from roles without finance.view', () => {
    metadata[ROLES_KEY] = ['ADMIN'];
    metadata[PERMISSIONS_KEY] = [PERMISSIONS.FINANCE_VIEW];
    expect(allows('REPORTS_MANAGER')).toBe(true);
    forbids('PRODUCT_MANAGER');
    forbids('ORDER_MANAGER');
  });

  it('restricts SUPER_ADMIN routes to the Super Admin', () => {
    metadata[ROLES_KEY] = ['SUPER_ADMIN'];
    expect(allows('SUPER_ADMIN')).toBe(true);
    forbids('ADMIN');
  });

  it('gives ADMIN only the dashboard by default, nothing unassigned', () => {
    expect(ROLE_PERMISSIONS.ADMIN).toEqual([PERMISSIONS.DASHBOARD_VIEW]);
    expect(effectivePermissions('ADMIN')).toEqual([PERMISSIONS.DASHBOARD_VIEW]);
    metadata[ROLES_KEY] = ['ADMIN'];
    for (const permission of GRANTABLE_PERMISSIONS.filter(
      (p) => p !== PERMISSIONS.DASHBOARD_VIEW,
    )) {
      metadata[PERMISSIONS_KEY] = [permission];
      forbids('ADMIN');
      expect(allows('ADMIN', [permission])).toBe(true);
      expect(allows('SUPER_ADMIN')).toBe(true);
    }
  });
});
