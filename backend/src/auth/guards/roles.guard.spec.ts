import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: { getAllAndOverride: jest.Mock };

  beforeEach(async () => {
    reflector = { getAllAndOverride: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RolesGuard,
        { provide: Reflector, useValue: reflector },
      ],
    }).compile();

    guard = module.get<RolesGuard>(RolesGuard);
  });

  function executionContext(request: Request & { user?: { role?: string } }) {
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

  it('allows requests when no roles are required', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);

    expect(guard.canActivate(executionContext({ headers: {} }))).toBe(true);
  });

  it('allows the required role and forbids other roles', () => {
    reflector.getAllAndOverride.mockReturnValue(['ADMIN']);

    expect(
      guard.canActivate(
        executionContext({
          headers: {},
          user: { role: 'ADMIN' },
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        executionContext({
          headers: {},
          user: { role: 'CUSTOMER' },
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
