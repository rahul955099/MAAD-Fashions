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
import { PERMISSIONS, effectivePermissions } from '../auth/permissions';
import {
  AdminTeamController,
  InvitationAcceptanceController,
} from './admin-team.controller';
import {
  AcceptInvitationDto,
  InvitationTokenDto,
  InviteTeamMemberDto,
  TRANSFER_CONFIRMATION,
  TransferOwnershipDto,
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

  it('rate limits sending invitations and ownership transfers', () => {
    for (const route of [
      handler(AdminTeamController, 'invite'),
      handler(AdminTeamController, 'resendInvitation'),
      handler(AdminTeamController, 'transferOwnership'),
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, route)).toEqual([
        ThrottlerGuard,
      ]);
    }
  });

  it('has no routes for editing roles or per-person permissions', () => {
    const proto = AdminTeamController.prototype as unknown as Record<
      string,
      unknown
    >;
    expect(proto.update).toBeUndefined();
    expect(proto.meta).toBeUndefined();
  });

  it('only the owner holds team.manage (ADMIN and customers are refused)', () => {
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
    const adminPermissions = effectivePermissions('ADMIN');
    expect(adminPermissions).not.toContain(PERMISSIONS.ADMIN_MANAGE);
    expect(() => guard.canActivate(context('ADMIN', adminPermissions))).toThrow(
      'You do not have permission',
    );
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

  // Same options as the global ValidationPipe (unknown fields are refused).
  const strict = { whitelist: true, forbidNonWhitelisted: true };

  it.each([[{}], [{ role: 'ADMIN' }]])(
    'accepts a valid invitation %j and normalises the email',
    async (extra) => {
      const dto = plainToInstance(InviteTeamMemberDto, {
        name: '  Ravi  ',
        email: ' Ravi@Example.COM ',
        ...extra,
      });
      await expect(validate(dto, strict)).resolves.toHaveLength(0);
      expect(dto.email).toBe('ravi@example.com');
      expect(dto.name).toBe('Ravi');
    },
  );

  it.each([
    [{ role: 'SUPER_ADMIN' }],
    [{ role: 'CUSTOMER' }],
    [{ role: 'PRODUCT_MANAGER' }],
    [{ permissions: ['reports.view'] }],
    [{ permissions: ['admin.manage'] }],
    [{ email: 'not-an-email' }],
  ])('rejects %j', async (change) => {
    const dto = plainToInstance(InviteTeamMemberDto, {
      name: 'x',
      email: 'x@example.com',
      ...change,
    });
    expect((await validate(dto, strict)).length).toBeGreaterThan(0);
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

describe('TransferOwnershipDto', () => {
  const valid = {
    newOwnerId: 7,
    currentPassword: 'Current-Password-1',
    confirmation: TRANSFER_CONFIRMATION,
  };
  const errorsFor = async (body: Record<string, unknown>) =>
    validate(plainToInstance(TransferOwnershipDto, body));

  it('accepts a complete, confirmed request', async () => {
    expect(await errorsFor(valid)).toHaveLength(0);
  });

  it.each([
    ['no password', { ...valid, currentPassword: '' }],
    ['a wrong confirmation phrase', { ...valid, confirmation: 'yes' }],
    ['no confirmation', { newOwnerId: 7, currentPassword: 'x' }],
    ['no new owner', { ...valid, newOwnerId: undefined }],
    ['a non-numeric new owner', { ...valid, newOwnerId: 'abc' }],
  ])('rejects %s', async (_label, body) => {
    expect((await errorsFor(body)).length).toBeGreaterThan(0);
  });
});
