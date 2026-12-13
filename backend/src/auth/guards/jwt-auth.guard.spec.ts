import { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { PrismaService } from '../../prisma/prisma.service';
import { PERMISSIONS } from '../permissions';
import { JwtAuthGuard } from './jwt-auth.guard';

type GuardRequest = Request & { user?: Record<string, unknown> };

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: { verifyAsync: jest.Mock };
  let prisma: { user: { findUnique: jest.Mock } };

  const dbUser = (overrides: Record<string, unknown> = {}) => ({
    id: 4,
    email: 'customer@example.com',
    role: 'CUSTOMER',
    isActive: true,
    tokenVersion: 0,
    permissions: [],
    ...overrides,
  });

  beforeEach(async () => {
    jwtService = { verifyAsync: jest.fn() };
    prisma = { user: { findUnique: jest.fn().mockResolvedValue(dbUser()) } };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtAuthGuard,
        { provide: JwtService, useValue: jwtService },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    guard = module.get<JwtAuthGuard>(JwtAuthGuard);
  });

  function context(request: GuardRequest): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({}),
        getNext: () => undefined,
      }),
    } as ExecutionContext;
  }

  const bearer = () =>
    ({ headers: { authorization: 'Bearer signed-token' } }) as GuardRequest;

  it('rejects missing and malformed bearer headers before verification', async () => {
    await expect(
      guard.canActivate(context({ headers: {} } as GuardRequest)),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      guard.canActivate(
        context({
          headers: { authorization: 'Bearer token extra' },
        } as GuardRequest),
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('attaches the CURRENT database role and permissions, not the token claim', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 4,
      email: 'customer@example.com',
      role: 'ADMIN', // stale/forged claim
      tv: 0,
    });
    const request = bearer();

    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(request.user).toEqual({
      sub: 4,
      email: 'customer@example.com',
      role: 'CUSTOMER',
      permissions: [],
    });
  });

  it('computes staff permissions from the database role', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 7,
      email: 'pm@x.test',
      tv: 2,
    });
    prisma.user.findUnique.mockResolvedValue(
      dbUser({ id: 7, role: 'PRODUCT_MANAGER', tokenVersion: 2 }),
    );
    const request = bearer();

    await guard.canActivate(context(request));
    expect(request.user?.permissions).toContain(PERMISSIONS.PRODUCTS_UPDATE);
    expect(request.user?.permissions).not.toContain(PERMISSIONS.ADMIN_MANAGE);
  });

  it('rejects suspended accounts with an otherwise valid token', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 4,
      email: 'c@x.test',
      tv: 0,
    });
    prisma.user.findUnique.mockResolvedValue(dbUser({ isActive: false }));

    await expect(guard.canActivate(context(bearer()))).rejects.toMatchObject({
      status: 401,
    });
  });

  it('rejects tokens issued before the account tokenVersion changed', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 4,
      email: 'c@x.test',
      tv: 0,
    });
    prisma.user.findUnique.mockResolvedValue(dbUser({ tokenVersion: 1 }));

    await expect(guard.canActivate(context(bearer()))).rejects.toMatchObject({
      status: 401,
    });
  });

  it('rejects deleted accounts and invalid claims', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 4, email: 'c@x.test' });
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(guard.canActivate(context(bearer()))).rejects.toMatchObject({
      status: 401,
    });

    for (const claims of [
      { sub: 0, email: 'c@x.test' },
      { sub: 4, email: '' },
      { sub: 4, email: 'c@x.test', tv: 'x' },
    ]) {
      jwtService.verifyAsync.mockResolvedValue(claims);
      await expect(guard.canActivate(context(bearer()))).rejects.toMatchObject({
        status: 401,
      });
    }

    jwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    await expect(guard.canActivate(context(bearer()))).rejects.toMatchObject({
      status: 401,
    });
  });
});
