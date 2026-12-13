import 'reflect-metadata';
import { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { PERMISSIONS_KEY } from '../auth/decorators/permissions.decorator';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  ALL_PERMISSIONS,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  effectivePermissions,
} from '../auth/permissions';
import {
  AdminTeamController,
  InvitationAcceptanceController,
} from './admin-team.controller';
import {
  AcceptInvitationDto,
  InvitationTokenDto,
  InviteTeamMemberDto,
} from './admin-team.dto';

/** A route handler as a metadata target, without detaching the method. */
function handler(target: { prototype: object }, name: string): object {
  return Object.getOwnPropertyDescriptor(target.prototype, name)
    ?.value as object;
}

describe('AdminTeamController authorization', () => {
  it('requires a signed-in staff member holding team.manage for every route', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminTeamController)).toEqual([
      JwtAuthGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, AdminTeamController)).toEqual([
      'ADMIN',
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, AdminTeamController)).toEqual([
      PERMISSIONS.ADMIN_MANAGE,
    ]);
  });

  it('rate limits sending invitations', () => {
    for (const route of [
      handler(AdminTeamController, 'invite'),
      handler(AdminTeamController, 'resendInvitation'),
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, route)).toEqual([
        ThrottlerGuard,
      ]);
    }
  });

  it('only the Super Admin holds team.manage (no role or grant gives it)', () => {
    const guard = new RolesGuard(new Reflector());
    const context = (role: string, permissions: string[]) =>
      ({
        getHandler: () => handler(AdminTeamController, 'invite'),
        getClass: () => AdminTeamController,
        switchToHttp: () => ({
          getRequest: () => ({ user: { role, permissions } }),
        }),
      }) as unknown as ExecutionContext;

    expect(
      guard.canActivate(
        context('SUPER_ADMIN', effectivePermissions('SUPER_ADMIN')),
      ),
    ).toBe(true);
    for (const role of Object.keys(ROLE_PERMISSIONS).filter(
      (r) => r !== 'SUPER_ADMIN',
    )) {
      // Even when someone tries to grant every permission to the role.
      const permissions = effectivePermissions(role, [...ALL_PERMISSIONS]);
      expect(permissions).not.toContain(PERMISSIONS.ADMIN_MANAGE);
      expect(() => guard.canActivate(context(role, permissions))).toThrow(
        'You do not have permission',
      );
    }
    expect(() => guard.canActivate(context('CUSTOMER', []))).toThrow();
  });
});

describe('InvitationAcceptanceController', () => {
  it('is public but rate limited', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, InvitationAcceptanceController),
    ).toEqual([ThrottlerGuard]);
  });
});

describe('invitation DTOs', () => {
  const TOKEN = 'A'.repeat(43);

  it('accepts a valid invitation and normalises the email', async () => {
    const dto = plainToInstance(InviteTeamMemberDto, {
      name: '  Ravi  ',
      email: ' Ravi@Example.COM ',
      role: 'PRODUCT_MANAGER',
      permissions: ['reports.view'],
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.email).toBe('ravi@example.com');
    expect(dto.name).toBe('Ravi');
  });

  it.each([
    [{ role: 'SUPER_ADMIN' }],
    [{ role: 'CUSTOMER' }],
    [{ permissions: ['admin.manage'] }],
    [{ permissions: ['system_settings.manage'] }],
    [{ permissions: ['audit.view'] }],
    [{ email: 'not-an-email' }],
  ])('rejects %j', async (change) => {
    const dto = plainToInstance(InviteTeamMemberDto, {
      name: 'x',
      email: 'x@example.com',
      role: 'ADMIN',
      ...change,
    });
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });

  it('enforces the token format and password rules on acceptance', async () => {
    await expect(
      validate(
        plainToInstance(AcceptInvitationDto, {
          token: TOKEN,
          password: 'Strong1Password',
        }),
      ),
    ).resolves.toHaveLength(0);
    for (const body of [
      { token: TOKEN, password: 'short1A' },
      { token: TOKEN, password: 'alllowercase1' },
      { token: TOKEN, password: 'NoDigitsHere' },
      { token: TOKEN, password: 'A1' + 'a'.repeat(80) },
      { token: 'short', password: 'Strong1Password' },
      { token: `${'A'.repeat(42)}!`, password: 'Strong1Password' },
    ]) {
      expect(
        (await validate(plainToInstance(AcceptInvitationDto, body))).length,
      ).toBeGreaterThan(0);
    }
    expect(
      (await validate(plainToInstance(InvitationTokenDto, { token: 'x' })))
        .length,
    ).toBeGreaterThan(0);
  });
});
