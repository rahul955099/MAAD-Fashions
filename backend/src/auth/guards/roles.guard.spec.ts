import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';

import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import {
  ALL_PERMISSIONS,
  OPERATIONAL_PERMISSIONS,
  OWNER_ONLY_PERMISSIONS,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  STAFF_ROLES,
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

  function asUser(role: string, permissions = effectivePermissions(role)) {
    const request = {
      headers: {},
      user: { role, permissions },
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

  const allows = (role: string, permissions?: string[]) =>
    guard.canActivate(asUser(role, permissions as never));
  const forbids = (role: string, permissions?: string[]) =>
    expect(() => guard.canActivate(asUser(role, permissions as never))).toThrow(
      ForbiddenException,
    );

  it('has exactly two staff roles: the owner and administrators', () => {
    expect([...STAFF_ROLES]).toEqual(['SUPER_ADMIN', 'ADMIN']);
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual([
      'ADMIN',
      'SUPER_ADMIN',
    ]);
  });

  it('gives every ADMIN all operational permissions and none of the owner ones', () => {
    expect(effectivePermissions('ADMIN').sort()).toEqual(
      [...OPERATIONAL_PERMISSIONS].sort(),
    );
    for (const permission of OWNER_ONLY_PERMISSIONS) {
      expect(effectivePermissions('ADMIN')).not.toContain(permission);
    }
    expect(effectivePermissions('SUPER_ADMIN').sort()).toEqual(
      [...ALL_PERMISSIONS].sort(),
    );
  });

  it('gives retired and unknown roles no permissions', () => {
    for (const role of [
      'CUSTOMER',
      'PRODUCT_MANAGER',
      'ORDER_MANAGER',
      'CUSTOMER_SUPPORT',
      'MARKETING_MANAGER',
      'REPORTS_MANAGER',
      '',
    ]) {
      expect(effectivePermissions(role)).toEqual([]);
    }
  });

  it('allows requests when no roles or permissions are required', () => {
    expect(allows('CUSTOMER')).toBe(true);
  });

  it('keeps unannotated staff routes for the owner only (safe by default)', () => {
    metadata[ROLES_KEY] = ['ADMIN'];
    expect(allows('SUPER_ADMIN')).toBe(true);
    forbids('ADMIN');
    forbids('CUSTOMER');
  });

  it('opens every operational route to ADMIN and the owner, never to customers', () => {
    metadata[ROLES_KEY] = ['ADMIN'];
    for (const permission of OPERATIONAL_PERMISSIONS) {
      metadata[PERMISSIONS_KEY] = [permission];
      expect(allows('ADMIN')).toBe(true);
      expect(allows('SUPER_ADMIN')).toBe(true);
      forbids('CUSTOMER');
      forbids('PRODUCT_MANAGER');
    }
  });

  it('reserves team, ownership, settings and audit routes for the owner', () => {
    metadata[ROLES_KEY] = ['ADMIN'];
    for (const permission of OWNER_ONLY_PERMISSIONS) {
      metadata[PERMISSIONS_KEY] = [permission];
      expect(allows('SUPER_ADMIN')).toBe(true);
      forbids('ADMIN');
      forbids('CUSTOMER');
    }
  });

  it('restricts SUPER_ADMIN routes to the owner', () => {
    metadata[ROLES_KEY] = ['SUPER_ADMIN'];
    expect(allows('SUPER_ADMIN')).toBe(true);
    forbids('ADMIN');
  });

  it('checks the permissions on the request, not just the role name', () => {
    metadata[ROLES_KEY] = ['ADMIN'];
    metadata[PERMISSIONS_KEY] = [PERMISSIONS.PRODUCTS_UPDATE];
    forbids('ADMIN', []);
  });
});
