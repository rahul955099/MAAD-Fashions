import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { hashSetupToken } from './setup-token';
import { SuperAdminSetupService } from './super-admin-setup.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('$2b$12$hashed-password'),
}));

const TOKEN = 'S'.repeat(43);
const EMAIL = 'owner@example.com';

type Row = Record<string, unknown>;

/** The first argument of the first call to a mock. */
function firstArg(fn: jest.Mock): { where?: Row; data: Row } {
  return (fn.mock.calls as unknown[][])[0][0] as { where?: Row; data: Row };
}
const firstData = (fn: jest.Mock) => firstArg(fn).data;

function setupRow(overrides: Row = {}): Row {
  return {
    id: 5,
    email: EMAIL,
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 10 * 60_000),
    deliveredByEmail: true,
    method: 'EMAIL_LINK',
    ...overrides,
  };
}

/**
 * $queryRaw answers, in order: the setup row, the Super Admin rows, the
 * account with the setup e-mail.
 */
function build(options: {
  setup?: Row | null;
  supers?: Row[];
  account?: Row | null;
}) {
  const prisma = {
    superAdminSetup: {
      findUnique: jest.fn().mockResolvedValue(options.setup ?? null),
      update: jest.fn().mockResolvedValue({}),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue(options.account ?? null),
      create: jest.fn().mockResolvedValue({ id: 90 }),
      update: jest.fn().mockResolvedValue({}),
    },
    adminActivityLog: { create: jest.fn().mockResolvedValue({}) },
    $queryRaw: jest
      .fn()
      .mockResolvedValueOnce(options.setup ? [options.setup] : [])
      .mockResolvedValueOnce(options.supers ?? [])
      .mockResolvedValueOnce(options.account ? [options.account] : []),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  return { prisma, service: new SuperAdminSetupService(prisma as never) };
}

function noAccountChange(prisma: ReturnType<typeof build>['prisma']) {
  expect(prisma.user.create).not.toHaveBeenCalled();
  expect(prisma.user.update).not.toHaveBeenCalled();
  expect(prisma.superAdminSetup.update).not.toHaveBeenCalled();
  expect(prisma.adminActivityLog.create).not.toHaveBeenCalled();
}

describe('SuperAdminSetupService', () => {
  it('looks the request up by the hash of the token only', async () => {
    const { service, prisma } = build({ setup: setupRow() });
    await expect(service.preview(TOKEN)).resolves.toMatchObject({
      email: EMAIL,
      existingAccount: false,
      alreadySuperAdmin: false,
    });
    expect(prisma.superAdminSetup.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tokenHash: hashSetupToken(TOKEN) } }),
    );
  });

  it.each([
    ['unknown', null],
    ['used', setupRow({ status: 'COMPLETED' })],
    ['cancelled', setupRow({ status: 'CANCELLED' })],
    ['expired', setupRow({ expiresAt: new Date(Date.now() - 1000) })],
  ])('refuses a %s link without changing anything', async (_l, setup) => {
    const { service, prisma } = build({ setup });
    await expect(service.complete(TOKEN, 'Password123')).rejects.toThrow(
      BadRequestException,
    );
    noAccountChange(prisma);
  });

  it('creates the Super Admin for a new e-mail, marks the link used and audits it', async () => {
    const { service, prisma } = build({ setup: setupRow() });
    await expect(
      service.complete(TOKEN, 'Password123', { ipAddress: '203.0.113.5' }),
    ).resolves.toMatchObject({ role: 'SUPER_ADMIN', email: EMAIL });
    expect(firstData(prisma.user.create)).toMatchObject({
      email: EMAIL,
      role: 'SUPER_ADMIN',
      passwordHash: '$2b$12$hashed-password',
    });
    expect(firstArg(prisma.superAdminSetup.update).where).toEqual({ id: 5 });
    expect(firstData(prisma.superAdminSetup.update)).toMatchObject({
      status: 'COMPLETED',
      completedUserId: 90,
    });
    expect(firstData(prisma.adminActivityLog.create)).toMatchObject({
      action: 'SUPER_ADMIN_BOOTSTRAPPED',
      actorId: 90,
      ipAddress: '203.0.113.5',
    });
  });

  it('never converts an existing customer without explicit confirmation', async () => {
    const customer = { id: 3, role: 'CUSTOMER', isActive: true };
    const { service, prisma } = build({ setup: setupRow(), account: customer });
    await expect(service.complete(TOKEN, 'Password123')).rejects.toThrow(
      ConflictException,
    );
    noAccountChange(prisma);
  });

  it('converts a confirmed customer account, ending its old sessions', async () => {
    const customer = { id: 3, role: 'CUSTOMER', isActive: true };
    const { service, prisma } = build({ setup: setupRow(), account: customer });
    await service.complete(TOKEN, 'Password123', {
      confirmAccountConversion: true,
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: expect.objectContaining({
        role: 'SUPER_ADMIN',
        permissions: [],
        passwordHash: '$2b$12$hashed-password',
        tokenVersion: { increment: 1 },
      }) as unknown,
    });
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.adminActivityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        details: expect.objectContaining({
          convertedCustomerAccount: true,
        }) as unknown,
      }) as unknown,
    });
  });

  it('refuses a second Super Admin', async () => {
    const { service, prisma } = build({
      setup: setupRow(),
      supers: [{ id: 1, email: 'someone-else@example.com' }],
    });
    await expect(service.complete(TOKEN, 'Password123')).rejects.toThrow(
      /already exists/,
    );
    noAccountChange(prisma);
  });

  it('refuses a team member account and a suspended customer', async () => {
    for (const account of [
      { id: 4, role: 'ADMIN', isActive: true },
      { id: 4, role: 'CUSTOMER', isActive: false },
    ]) {
      const { service, prisma } = build({ setup: setupRow(), account });
      await expect(
        service.complete(TOKEN, 'Password123', {
          confirmAccountConversion: true,
        }),
      ).rejects.toThrow();
      noAccountChange(prisma);
    }
  });

  it('only sets a new password when the e-mail is already the Super Admin', async () => {
    const owner = { id: 1, role: 'SUPER_ADMIN', isActive: true };
    const { service, prisma } = build({
      setup: setupRow(),
      supers: [{ id: 1, email: EMAIL }],
      account: owner,
    });
    await service.complete(TOKEN, 'Password123');
    const data = (prisma.user.update.mock.calls[0] as [{ data: Row }])[0].data;
    expect(data).not.toHaveProperty('role');
    expect(data).toMatchObject({ passwordHash: '$2b$12$hashed-password' });
    expect(prisma.adminActivityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'SUPER_ADMIN_PASSWORD_SET',
      }) as unknown,
    });
  });

  describe('in production', () => {
    const previous = process.env.NODE_ENV;
    beforeEach(() => {
      process.env.NODE_ENV = 'production';
    });
    afterEach(() => {
      process.env.NODE_ENV = previous;
    });

    it('refuses a printed (not e-mailed) link', async () => {
      const { service, prisma } = build({
        setup: setupRow({ deliveredByEmail: false }),
      });
      await expect(service.preview(TOKEN)).rejects.toThrow(ForbiddenException);
      await expect(service.complete(TOKEN, 'Password123')).rejects.toThrow(
        ForbiddenException,
      );
      noAccountChange(prisma);
    });

    it('accepts an e-mailed link', async () => {
      const { service, prisma } = build({ setup: setupRow() });
      await service.complete(TOKEN, 'Password123');
      expect(prisma.user.create).toHaveBeenCalledTimes(1);
    });
  });
});
