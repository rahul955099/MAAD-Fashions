import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import type { AuditService } from '../audit/audit.service';
import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import { AdminTeamService } from './admin-team.service';

const OWNER_ID = 1;
const ADMIN_ID = 7;
const PASSWORD = 'Owner-Password-1';

type LockedRow = { id: number; role: string; isActive: boolean };

async function setup(options: {
  owner?: { role: string; isActive: boolean } | null;
  locked?: LockedRow[];
  failUpdate?: boolean;
}) {
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  const owner =
    options.owner === null
      ? null
      : { role: 'SUPER_ADMIN', isActive: true, ...options.owner, passwordHash };
  const locked = options.locked ?? [
    { id: OWNER_ID, role: 'SUPER_ADMIN', isActive: true },
    { id: ADMIN_ID, role: 'ADMIN', isActive: true },
  ];
  const calls: string[] = [];
  const tx = {
    $queryRaw: jest.fn((strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FOR UPDATE')) {
        calls.push('lock');
        return Promise.resolve(locked);
      }
      calls.push(sql.includes('set_config') ? 'flag' : 'sql');
      return Promise.resolve([]);
    }),
    user: {
      update: jest.fn((args: { where: { id: number }; data: unknown }) => {
        calls.push(`update:${args.where.id}`);
        if (options.failUpdate) {
          return Promise.reject(new Error('check_violation'));
        }
        return Promise.resolve({});
      }),
    },
    adminActivityLog: {
      create: jest.fn(() => {
        calls.push('audit');
        return Promise.resolve({});
      }),
    },
  };
  const prisma = {
    user: { findUnique: jest.fn(() => Promise.resolve(owner)) },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const record = jest.fn(() => Promise.resolve());
  const service = new AdminTeamService(
    prisma as unknown as PrismaService,
    { record } as unknown as AuditService,
    { provider: 'log' } as unknown as MailService,
  );
  return { service, prisma, tx, record, calls };
}

const request = { newOwnerId: ADMIN_ID, currentPassword: PASSWORD };

describe('AdminTeamService.transferOwnership', () => {
  it('demotes the owner, then promotes the new owner, in one transaction', async () => {
    const { service, prisma, tx, calls } = await setup({});
    const result = await service.transferOwnership(
      OWNER_ID,
      request,
      '10.0.0.1',
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    // Lock both rows, flag the transfer, demote first, promote second, audit.
    expect(calls).toEqual([
      'lock',
      'flag',
      `update:${OWNER_ID}`,
      `update:${ADMIN_ID}`,
      'audit',
    ]);
    expect(tx.user.update).toHaveBeenNthCalledWith(1, {
      where: { id: OWNER_ID },
      data: { role: 'ADMIN', tokenVersion: { increment: 1 } },
    });
    expect(tx.user.update).toHaveBeenNthCalledWith(2, {
      where: { id: ADMIN_ID },
      data: expect.objectContaining({
        role: 'SUPER_ADMIN',
        tokenVersion: { increment: 1 },
      }) as unknown,
    });
    expect(tx.adminActivityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: OWNER_ID,
        action: 'OWNERSHIP_TRANSFERRED',
        targetId: String(ADMIN_ID),
        details: { previousOwnerId: OWNER_ID, newOwnerId: ADMIN_ID },
      }) as unknown,
    });
    expect(result).toMatchObject({
      success: true,
      previousOwnerId: OWNER_ID,
      newOwnerId: ADMIN_ID,
    });
  });

  it('refuses a wrong password without starting a transaction, and records it', async () => {
    const { service, prisma, record } = await setup({});
    await expect(
      service.transferOwnership(OWNER_ID, {
        ...request,
        currentPassword: 'wrong-password',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(
      OWNER_ID,
      expect.objectContaining({ action: 'OWNERSHIP_TRANSFER_REAUTH_FAILED' }),
    );
  });

  it('refuses a transfer to yourself', async () => {
    const { service, prisma } = await setup({});
    await expect(
      service.transferOwnership(OWNER_ID, { ...request, newOwnerId: OWNER_ID }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['an ADMIN', { role: 'ADMIN', isActive: true }],
    ['a suspended owner', { role: 'SUPER_ADMIN', isActive: false }],
    ['a customer', { role: 'CUSTOMER', isActive: true }],
  ])('refuses when the caller is %s', async (_label, owner) => {
    const { service, prisma } = await setup({ owner });
    await expect(service.transferOwnership(OWNER_ID, request)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['a customer', 'CUSTOMER', true, NotFoundException],
    ['a missing account', null, true, NotFoundException],
    ['a suspended administrator', 'ADMIN', false, BadRequestException],
  ])(
    'refuses %s as the new owner and changes nothing',
    async (_label, role, isActive, error) => {
      const locked: LockedRow[] = [
        { id: OWNER_ID, role: 'SUPER_ADMIN', isActive: true },
      ];
      if (role) locked.push({ id: ADMIN_ID, role, isActive });
      const { service, tx } = await setup({ locked });
      await expect(
        service.transferOwnership(OWNER_ID, request),
      ).rejects.toThrow(error);
      expect(tx.user.update).not.toHaveBeenCalled();
    },
  );

  it('re-checks the owner under the row lock (a concurrent change wins)', async () => {
    const { service, tx } = await setup({
      locked: [
        { id: OWNER_ID, role: 'ADMIN', isActive: true },
        { id: ADMIN_ID, role: 'ADMIN', isActive: true },
      ],
    });
    await expect(service.transferOwnership(OWNER_ID, request)).rejects.toThrow(
      ForbiddenException,
    );
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('maps a database refusal to a safe "nothing changed" error', async () => {
    const { service } = await setup({ failUpdate: true });
    await expect(service.transferOwnership(OWNER_ID, request)).rejects.toThrow(
      ConflictException,
    );
  });
});
