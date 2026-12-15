import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  CLAIM_CONFIRMATION_REQUIRED,
  CLAIM_SAME_PASSWORD,
  CLAIM_WRONG_PASSWORD,
  NO_OPEN_CLAIM,
  SuperAdminSetupService,
} from './super-admin-setup.service';

const STORED_HASH = '$2b$12$stored-customer-password-hash';
const CURRENT = 'Current1password';
const NEW = 'NewOwner1password';

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('$2b$12$new-password-hash'),
  compare: jest.fn((plain: string, hash: string) =>
    Promise.resolve(
      hash === '$2b$12$stored-customer-password-hash' &&
        plain === 'Current1password',
    ),
  ),
}));

const USER_ID = 42;
const EMAIL = 'owner@example.com';
type Row = Record<string, unknown>;

function claimRow(overrides: Row = {}): Row {
  return {
    id: 7,
    email: EMAIL,
    expiresAt: new Date(Date.now() + 10 * 60_000),
    ...overrides,
  };
}

function userRow(overrides: Row = {}): Row {
  return {
    id: USER_ID,
    email: EMAIL,
    role: 'CUSTOMER',
    isActive: true,
    passwordHash: STORED_HASH,
    ...overrides,
  };
}

/**
 * findFirst answers whether a claim is open; $queryRaw answers, in order:
 * the locked claim row, the Super Admin rows, the locked account row.
 */
function build(
  options: {
    open?: Row | null;
    account?: Row | null;
    locked?: Row | null;
    supers?: Row[];
    user?: Row | null;
  } = {},
) {
  const prisma = {
    superAdminSetup: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          options.open === undefined ? { id: 7 } : options.open,
        ),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: {
      findUnique: jest
        .fn()
        .mockResolvedValue(
          options.account === undefined
            ? { passwordHash: STORED_HASH }
            : options.account,
        ),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn(),
    },
    adminActivityLog: { create: jest.fn().mockResolvedValue({}) },
    $queryRaw: jest
      .fn()
      .mockResolvedValueOnce(
        options.locked === null ? [] : [options.locked ?? claimRow()],
      )
      .mockResolvedValueOnce(options.supers ?? [])
      .mockResolvedValueOnce(
        options.user === null ? [] : [options.user ?? userRow()],
      ),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  return { prisma, service: new SuperAdminSetupService(prisma as never) };
}

const confirm = { confirmAccountConversion: true, ipAddress: '203.0.113.9' };

function noRoleChange(prisma: ReturnType<typeof build>['prisma']) {
  expect(prisma.user.update).not.toHaveBeenCalled();
  expect(prisma.user.create).not.toHaveBeenCalled();
  expect(prisma.superAdminSetup.update).not.toHaveBeenCalled();
}

describe('SuperAdminSetupService: existing-account claim', () => {
  it('converts the same signed-in account in place, ends its sessions and audits it', async () => {
    const { service, prisma } = build();
    await expect(
      service.claim(USER_ID, CURRENT, NEW, confirm),
    ).resolves.toMatchObject({
      email: EMAIL,
      role: 'SUPER_ADMIN',
    });

    // Same row, updated (never created): the id and customer data stay.
    expect(prisma.user.create).not.toHaveBeenCalled();
    const update = (prisma.user.update.mock.calls as unknown[][])[0][0] as {
      where: Row;
      data: Row;
    };
    expect(update.where).toEqual({ id: USER_ID });
    expect(update.data).toMatchObject({
      role: 'SUPER_ADMIN',
      permissions: [],
      passwordHash: '$2b$12$new-password-hash',
      tokenVersion: { increment: 1 },
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
    });

    expect(prisma.superAdminSetup.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: expect.objectContaining({
          status: 'COMPLETED',
          completedUserId: USER_ID,
        }) as unknown,
      }),
    );
    expect(prisma.adminActivityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: USER_ID,
        action: 'SUPER_ADMIN_BOOTSTRAPPED',
        targetId: String(USER_ID),
        ipAddress: '203.0.113.9',
        details: expect.objectContaining({
          via: 'super-admin-account-claim',
          convertedCustomerAccount: true,
        }) as unknown,
      }) as unknown,
    });
    // Neither password ever reaches the audit log.
    const logged = JSON.stringify(prisma.adminActivityLog.create.mock.calls);
    expect(logged).not.toContain(CURRENT);
    expect(logged).not.toContain(NEW);
  });

  it('looks only for an open, unexpired claim for this account id', async () => {
    const { service, prisma } = build();
    await service.claim(USER_ID, CURRENT, NEW, confirm);
    expect(prisma.superAdminSetup.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          method: 'ACCOUNT_CLAIM',
          targetUserId: USER_ID,
          status: 'PENDING',
        }) as unknown,
      }),
    );
  });

  it('requires explicit confirmation before anything else', async () => {
    const { service, prisma } = build();
    await expect(
      service.claim(USER_ID, CURRENT, NEW, { confirmAccountConversion: false }),
    ).rejects.toThrow(CLAIM_CONFIRMATION_REQUIRED);
    expect(prisma.superAdminSetup.findFirst).not.toHaveBeenCalled();
    noRoleChange(prisma);
  });

  it('refuses when no claim is open, without checking the password', async () => {
    const bcrypt = jest.requireMock<{ compare: jest.Mock }>('bcrypt');
    bcrypt.compare.mockClear();
    const { service, prisma } = build({ open: null });
    await expect(service.claim(USER_ID, CURRENT, NEW, confirm)).rejects.toThrow(
      NO_OPEN_CLAIM,
    );
    expect(bcrypt.compare).not.toHaveBeenCalled();
    noRoleChange(prisma);
    expect(prisma.superAdminSetup.updateMany).not.toHaveBeenCalled();
  });

  it('cancels the claim after one wrong current password and audits it (403, session kept)', async () => {
    const { service, prisma } = build();
    const attempt = service.claim(USER_ID, 'Wrong1password', NEW, confirm);
    await expect(attempt).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      build().service.claim(USER_ID, 'Wrong1password', NEW, confirm),
    ).rejects.toThrow(CLAIM_WRONG_PASSWORD);

    expect(prisma.superAdminSetup.updateMany).toHaveBeenCalledWith({
      where: { id: 7, status: 'PENDING' },
      data: expect.objectContaining({ status: 'CANCELLED' }) as unknown,
    });
    expect(prisma.adminActivityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'SUPER_ADMIN_CLAIM_CANCELLED',
        actorId: USER_ID,
        details: { reason: 'wrong_current_password' },
      }) as unknown,
    });
    expect(
      JSON.stringify(prisma.adminActivityLog.create.mock.calls),
    ).not.toContain('Wrong1password');
    noRoleChange(prisma);
  });

  it('refuses reusing the current password as the new one', async () => {
    const { service, prisma } = build();
    await expect(
      service.claim(USER_ID, CURRENT, CURRENT, confirm),
    ).rejects.toThrow(CLAIM_SAME_PASSWORD);
    noRoleChange(prisma);
  });

  it('refuses a claim that expired or was taken while waiting for the lock', async () => {
    for (const locked of [
      null,
      claimRow({ expiresAt: new Date(Date.now() - 1000) }),
    ]) {
      const { service, prisma } = build({ locked });
      await expect(
        service.claim(USER_ID, CURRENT, NEW, confirm),
      ).rejects.toThrow(NO_OPEN_CLAIM);
      noRoleChange(prisma);
    }
  });

  it('refuses when a Super Admin already exists', async () => {
    const { service, prisma } = build({ supers: [{ id: 1 }] });
    await expect(
      service.claim(USER_ID, CURRENT, NEW, confirm),
    ).rejects.toBeInstanceOf(ConflictException);
    noRoleChange(prisma);
  });

  it('refuses a team member, a suspended account and an e-mail mismatch', async () => {
    const cases: [Row, unknown][] = [
      [userRow({ role: 'ADMIN' }), ConflictException],
      [userRow({ isActive: false }), ForbiddenException],
      [userRow({ email: 'someone-else@example.com' }), BadRequestException],
    ];
    for (const [user, error] of cases) {
      const { service, prisma } = build({ user });
      await expect(
        service.claim(USER_ID, CURRENT, NEW, confirm),
      ).rejects.toBeInstanceOf(error as never);
      noRoleChange(prisma);
    }
  });

  it('refuses if the password changed after it was checked', async () => {
    const { service, prisma } = build({
      user: userRow({ passwordHash: '$2b$12$changed-meanwhile' }),
    });
    await expect(service.claim(USER_ID, CURRENT, NEW, confirm)).rejects.toThrow(
      NO_OPEN_CLAIM,
    );
    noRoleChange(prisma);
  });

  it('reports claim status only for the signed-in account', async () => {
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    const { service, prisma } = build({ open: { email: EMAIL, expiresAt } });
    await expect(service.claimStatus(USER_ID)).resolves.toEqual({
      open: true,
      email: EMAIL,
      expiresAt,
    });
    expect(prisma.superAdminSetup.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ targetUserId: USER_ID }) as unknown,
      }),
    );
    await expect(
      build({ open: null }).service.claimStatus(USER_ID),
    ).resolves.toEqual({
      open: false,
    });
  });
});
