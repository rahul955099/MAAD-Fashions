import { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: { verifyAsync: jest.Mock };

  beforeEach(async () => {
    jwtService = { verifyAsync: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtAuthGuard,
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    guard = module.get<JwtAuthGuard>(JwtAuthGuard);
  });

  function executionContext(
    request: Request & { user?: unknown },
  ): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({}),
        getNext: () => undefined,
      }),
    } as ExecutionContext;
  }

  it('rejects missing and malformed bearer headers before verification', async () => {
    await expect(
      guard.canActivate(executionContext({ headers: {} } as Request)),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      guard.canActivate(
        executionContext({
          headers: { authorization: 'Bearer token extra' },
        } as Request),
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('verifies a well-formed token and attaches valid claims to the request', async () => {
    const request = {
      headers: { authorization: 'Bearer signed-token' },
    } as Request & { user?: unknown };
    jwtService.verifyAsync.mockResolvedValue({
      sub: 4,
      email: 'customer@example.com',
      role: 'CUSTOMER',
    });

    await expect(
      guard.canActivate(executionContext(request)),
    ).resolves.toBe(true);

    expect(jwtService.verifyAsync).toHaveBeenCalledWith('signed-token');
    expect(request.user).toEqual({
      sub: 4,
      email: 'customer@example.com',
      role: 'CUSTOMER',
    });
  });

  it('rejects verified tokens with invalid identity or role claims', async () => {
    jwtService.verifyAsync.mockResolvedValue({
      sub: 0,
      email: 'customer@example.com',
      role: 'ADMIN',
    });

    await expect(
      guard.canActivate(
        executionContext({
          headers: { authorization: 'Bearer signed-token' },
        } as Request),
      ),
    ).rejects.toMatchObject({ status: 401 });
  });
});
