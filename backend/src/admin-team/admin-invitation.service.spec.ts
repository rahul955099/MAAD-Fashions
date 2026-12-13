import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { hashSetupToken } from '../auth/setup-token';
import { AdminInvitationService } from './admin-invitation.service';
import { MAX_INVITATION_SENDS } from './invitation-helpers';

jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('$2b$12$hashed-password'),
}));

const OWNER_ID = 1;
const HOUR = 3_600_000;

type Row = Record<string, unknown>;

/** Typed access to a recorded mock call argument. */
function argOf(fn: jest.Mock, call = 0, arg = 0): Row {
  return (fn.mock.calls as unknown[][])[call][arg] as Row;
}

function invitationRow(overrides: Row = {}): Row {
  return {
    id: 10,
    email: 'invitee@example.com',
    name: 'Invitee',
    role: 'PRODUCT_MANAGER',
    permissions: [],
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 72 * HOUR),
    deliveredByEmail: false,
    sendCount: 1,
    lastSentAt: new Date(Date.now() - 10 * 60_000),
    acceptedAt: null,
    revokedAt: null,
    declinedAt: null,
    createdAt: new Date(),
    invitedBy: { id: OWNER_ID, name: 'Owner' },
    acceptedUser: null,
    ...overrides,
  };
}

function setup(
  options: {
    actor?: Row | null;
    users?: Record<string, Row>;
    provider?: 'resend' | 'log' | 'disabled';
    sendResult?: boolean;
  } = {},
) {
  const actor =
    options.actor === undefined
      ? { role: 'SUPER_ADMIN', isActive: true }
      : options.actor;
  const users = options.users ?? {};

  const prisma = {
    user: {
      findUnique: jest.fn(({ where }: { where: Row }) =>
        Promise.resolve(
          where.id !== undefined
            ? actor
            : (users[where.email as string] ?? null),
        ),
      ),
      findUniqueOrThrow: jest.fn(({ where }: { where: Row }) =>
        Promise.resolve(
          Object.values(users).find((user) => user.id === where.id),
        ),
      ),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({ id: 77 }),
    },
    adminInvitation: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(({ data }: { data: Row }) =>
        Promise.resolve(invitationRow({ ...data, id: 10 })),
      ),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    adminActivityLog: { create: jest.fn().mockResolvedValue({}) },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );

  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  // Mocked e-mail provider: nothing is ever sent.
  const mail = {
    provider: options.provider ?? 'resend',
    send: jest.fn().mockResolvedValue(options.sendResult ?? true),
  };
  const service = new AdminInvitationService(
    prisma as never,
    audit as never,
    mail as never,
  );
  return { service, prisma, audit, mail };
}

const auditActions = (audit: { record: jest.Mock }) =>
  audit.record.mock.calls.map(
    (call: [number, { action: string }]) => call[1].action,
  );

describe('AdminInvitationService.invite', () => {
  const input = {
    name: 'Invitee',
    email: 'Invitee@Example.com ',
    role: 'PRODUCT_MANAGER',
  };

  it.each(['SUPER_ADMIN', 'CUSTOMER', 'OWNER'])(
    'refuses to invite role %s',
    async (role) => {
      const { service, prisma } = setup();
      await expect(
        service.invite(OWNER_ID, { ...input, role }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
    },
  );

  it.each(['admin.manage', 'system_settings.manage', 'audit.view', 'made.up'])(
    'refuses to grant restricted permission %s',
    async (permission) => {
      const { service, prisma } = setup();
      await expect(
        service.invite(OWNER_ID, { ...input, permissions: [permission] }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['an ADMIN', { role: 'ADMIN', isActive: true }],
    ['a suspended Super Admin', { role: 'SUPER_ADMIN', isActive: false }],
    ['an unknown account', null],
  ])('refuses %s as the inviter', async (_label, actor) => {
    const { service, prisma } = setup({ actor });
    await expect(service.invite(5, input)).rejects.toThrow(ForbiddenException);
    expect(prisma.adminInvitation.create).not.toHaveBeenCalled();
  });

  it('never changes an existing customer account when inviting it', async () => {
    const { service, prisma } = setup({
      users: {
        'invitee@example.com': { id: 3, role: 'CUSTOMER', isActive: true },
      },
    });
    await service.invite(OWNER_ID, input);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
    const data = argOf(prisma.adminInvitation.create).data;
    expect(data).toMatchObject({
      email: 'invitee@example.com',
      activeEmail: 'invitee@example.com',
      role: 'PRODUCT_MANAGER',
      invitedById: OWNER_ID,
    });
  });

  it('refuses an email that already belongs to staff', async () => {
    const { service } = setup({
      users: { 'invitee@example.com': { id: 3, role: 'ORDER_MANAGER' } },
    });
    await expect(service.invite(OWNER_ID, input)).rejects.toThrow(
      ConflictException,
    );
  });

  it('reports a duplicate pending invitation as a conflict', async () => {
    const { service, prisma } = setup();
    prisma.adminInvitation.create.mockRejectedValueOnce({ code: 'P2002' });
    await expect(service.invite(OWNER_ID, input)).rejects.toThrow(
      /pending invitation already exists/,
    );
  });

  it('expires a stale pending invitation before creating a new one', async () => {
    const { service, prisma } = setup();
    await service.invite(OWNER_ID, input);
    expect(prisma.adminInvitation.updateMany).toHaveBeenCalledWith({
      where: {
        activeEmail: 'invitee@example.com',
        expiresAt: { lte: expect.any(Date) as Date },
      },
      data: { status: 'EXPIRED', activeEmail: null },
    });
  });

  it('e-mails a one-time link whose hash is the only thing stored', async () => {
    const { service, prisma, mail, audit } = setup();
    const result = await service.invite(OWNER_ID, input);

    expect(mail.send).toHaveBeenCalledTimes(1);
    const message = argOf(mail.send) as { to: string; text: string };
    expect(message.to).toBe('invitee@example.com');
    const token = /#token=([A-Za-z0-9_-]{43})/.exec(message.text)?.[1];
    expect(token).toBeDefined();
    const stored = argOf(prisma.adminInvitation.create).data as Row;
    expect(stored.tokenHash).toBe(hashSetupToken(token!));
    expect(JSON.stringify(stored)).not.toContain(token);

    expect(result.emailSent).toBe(true);
    expect(result).not.toHaveProperty('setupUrl');
    expect(JSON.stringify(result)).not.toContain('tokenHash');
    expect(auditActions(audit)).toEqual([
      'INVITATION_CREATED',
      'INVITATION_SENT',
    ]);
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain(token);
  });

  it.each(['disabled', 'log'] as const)(
    'gives the owner a one-time link when the mail provider is %s',
    async (provider) => {
      const { service, mail, audit } = setup({ provider });
      const result = await service.invite(OWNER_ID, input);
      expect(mail.send).not.toHaveBeenCalled();
      expect(result.emailSent).toBe(false);
      expect(result.setupUrl).toMatch(
        /\/admin\/accept-invitation#token=[A-Za-z0-9_-]{43}$/,
      );
      expect(auditActions(audit)).toEqual([
        'INVITATION_CREATED',
        'INVITATION_EMAIL_FAILED',
      ]);
      expect(JSON.stringify(audit.record.mock.calls)).not.toContain(
        result.setupUrl!.split('#token=')[1],
      );
    },
  );

  it('falls back to the copy link when sending fails', async () => {
    const { service, audit } = setup({ sendResult: false });
    const result = await service.invite(OWNER_ID, input);
    expect(result.emailSent).toBe(false);
    expect(result.setupUrl).toBeDefined();
    expect(argOf(audit.record, 1, 1)).toMatchObject({
      action: 'INVITATION_EMAIL_FAILED',
      details: { reason: 'send_failed' },
    });
  });

  const deliveryUpdates = (prisma: {
    adminInvitation: { updateMany: jest.Mock };
  }) =>
    prisma.adminInvitation.updateMany.mock.calls
      .map((call: [{ where: Row; data: Row }]) => call[0])
      .filter((arg) => 'deliveredByEmail' in arg.data);

  it('records e-mail delivery only after a successful send, for that token only', async () => {
    const { service, prisma } = setup();
    const result = await service.invite(OWNER_ID, input);
    const stored = argOf(prisma.adminInvitation.create).data as Row;
    expect(deliveryUpdates(prisma)).toEqual([
      {
        where: { id: 10, tokenHash: stored.tokenHash },
        data: { deliveredByEmail: true },
      },
    ]);
    expect(result.invitation.deliveredByEmail).toBe(true);
  });

  it('does not record delivery when the send fails', async () => {
    const { service, prisma } = setup({ sendResult: false });
    const result = await service.invite(OWNER_ID, input);
    expect(deliveryUpdates(prisma)).toEqual([]);
    expect(result.invitation.deliveredByEmail).toBe(false);
  });

  describe('for an e-mail that already has a customer account', () => {
    const customer = {
      'invitee@example.com': { id: 3, role: 'CUSTOMER', isActive: true },
    };

    it.each([
      ['the send fails', { sendResult: false }],
      ['e-mail is not configured', { provider: 'disabled' as const }],
      ['only the log provider is set', { provider: 'log' as const }],
    ])('never returns a copy link when %s', async (_label, options) => {
      const { service, prisma, audit } = setup({ users: customer, ...options });
      const result = await service.invite(OWNER_ID, input);
      expect(result.emailSent).toBe(false);
      expect(result.requiresEmailDelivery).toBe(true);
      expect(result).not.toHaveProperty('setupUrl');
      expect(JSON.stringify(result)).not.toMatch(/#token=/);
      expect(deliveryUpdates(prisma)).toEqual([]);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(argOf(audit.record, 1, 1)).toMatchObject({
        action: 'INVITATION_EMAIL_FAILED',
        details: { existingAccount: true },
      });
    });

    it('marks the invitation delivered when the e-mail is sent', async () => {
      const { service, prisma } = setup({ users: customer });
      const result = await service.invite(OWNER_ID, input);
      expect(result.emailSent).toBe(true);
      expect(result).not.toHaveProperty('requiresEmailDelivery');
      expect(deliveryUpdates(prisma)).toHaveLength(1);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });
});

describe('AdminInvitationService.resend / revoke', () => {
  it('issues a new token and invalidates the old hash', async () => {
    const { service, prisma, mail, audit } = setup();
    const old = invitationRow({ tokenHash: 'f'.repeat(64) });
    prisma.adminInvitation.findUnique.mockResolvedValue(old);
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
      invitationRow({ sendCount: 2 }),
    );

    await service.resend(OWNER_ID, 10);
    const call = argOf(prisma.adminInvitation.updateMany) as {
      where: Row;
      data: Row;
    };
    // Optimistic check: only the version we read is updated.
    expect(call.where).toMatchObject({ id: 10, sendCount: 1 });
    expect(call.data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(call.data.tokenHash).not.toBe(old.tokenHash);
    expect(call.data).toMatchObject({
      status: 'PENDING',
      activeEmail: 'invitee@example.com',
      // The new link has not been delivered yet.
      deliveredByEmail: false,
      sendCount: { increment: 1 },
    });
    const sentToken = /#token=([A-Za-z0-9_-]{43})/.exec(
      (argOf(mail.send) as { text: string }).text,
    )?.[1];
    expect(hashSetupToken(sentToken!)).toBe(call.data.tokenHash);
    expect(auditActions(audit)).toEqual([
      'INVITATION_RESENT',
      'INVITATION_SENT',
    ]);
    // Delivery is recorded against the new token only.
    expect(argOf(prisma.adminInvitation.updateMany, 1, 0)).toEqual({
      where: { id: 10, tokenHash: call.data.tokenHash },
      data: { deliveredByEmail: true },
    });
  });

  it('a failed resend to an existing account leaves it undelivered and gives no link', async () => {
    const { service, prisma } = setup({
      sendResult: false,
      users: {
        'invitee@example.com': { id: 3, role: 'CUSTOMER', isActive: true },
      },
    });
    prisma.adminInvitation.findUnique.mockResolvedValue(
      invitationRow({ deliveredByEmail: true }),
    );
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
      invitationRow({ sendCount: 2 }),
    );
    const result = await service.resend(OWNER_ID, 10);
    expect(prisma.adminInvitation.updateMany).toHaveBeenCalledTimes(1);
    expect(argOf(prisma.adminInvitation.updateMany).data).toMatchObject({
      deliveredByEmail: false,
    });
    expect(result).toMatchObject({
      emailSent: false,
      requiresEmailDelivery: true,
    });
    expect(result).not.toHaveProperty('setupUrl');
    expect(result.invitation.deliveredByEmail).toBe(false);
  });

  it('enforces the resend cooldown and the send limit', async () => {
    const { service, prisma } = setup();
    prisma.adminInvitation.findUnique.mockResolvedValueOnce(
      invitationRow({ lastSentAt: new Date() }),
    );
    await expect(service.resend(OWNER_ID, 10)).rejects.toThrow(HttpException);
    prisma.adminInvitation.findUnique.mockResolvedValueOnce(
      invitationRow({ sendCount: MAX_INVITATION_SENDS }),
    );
    await expect(service.resend(OWNER_ID, 10)).rejects.toThrow(
      /maximum number of times/,
    );
    expect(prisma.adminInvitation.updateMany).not.toHaveBeenCalled();
  });

  it.each(['ACCEPTED', 'REVOKED'])(
    'cannot resend a %s invitation',
    async (status) => {
      const { service, prisma } = setup();
      prisma.adminInvitation.findUnique.mockResolvedValue(
        invitationRow({ status }),
      );
      await expect(service.resend(OWNER_ID, 10)).rejects.toThrow(
        ConflictException,
      );
    },
  );

  it('cannot resend once the invitee became staff some other way', async () => {
    const { service, prisma } = setup({
      users: { 'invitee@example.com': { id: 3, role: 'ADMIN' } },
    });
    prisma.adminInvitation.findUnique.mockResolvedValue(invitationRow());
    await expect(service.resend(OWNER_ID, 10)).rejects.toThrow(
      ConflictException,
    );
  });

  it('revokes only pending invitations', async () => {
    const { service, prisma } = setup();
    prisma.adminInvitation.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.adminInvitation.findUnique.mockResolvedValueOnce({
      status: 'ACCEPTED',
    });
    await expect(service.revoke(OWNER_ID, 10)).rejects.toThrow(
      ConflictException,
    );

    prisma.adminInvitation.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.adminInvitation.findUnique.mockResolvedValueOnce(null);
    await expect(service.revoke(OWNER_ID, 99)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('revoking clears the active email so a new invitation is possible', async () => {
    const { service, prisma, audit } = setup();
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
      invitationRow({ status: 'REVOKED', revokedAt: new Date() }),
    );
    const result = await service.revoke(OWNER_ID, 10);
    expect(prisma.adminInvitation.updateMany).toHaveBeenCalledWith({
      where: { id: 10, status: 'PENDING' },
      data: {
        status: 'REVOKED',
        activeEmail: null,
        revokedAt: expect.any(Date) as Date,
      },
    });
    expect(result.status).toBe('REVOKED');
    expect(auditActions(audit)).toEqual(['INVITATION_REVOKED']);
  });

  it('non-owners cannot resend or revoke', async () => {
    const { service, prisma } = setup({
      actor: { role: 'ADMIN', isActive: true },
    });
    await expect(service.resend(5, 10)).rejects.toThrow(ForbiddenException);
    await expect(service.revoke(5, 10)).rejects.toThrow(ForbiddenException);
    expect(prisma.adminInvitation.updateMany).not.toHaveBeenCalled();
  });
});

describe('AdminInvitationService.preview / accept', () => {
  const TOKEN = 'A'.repeat(43);

  it('rejects unknown tokens', async () => {
    const { service, prisma } = setup();
    await expect(service.preview(TOKEN)).rejects.toThrow(BadRequestException);
    prisma.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.accept(TOKEN, 'Password123')).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it.each([
    ['expired', { expiresAt: new Date(Date.now() - 1000) }, /expired/],
    ['expired (stored)', { status: 'EXPIRED' }, /expired/],
    ['revoked', { status: 'REVOKED', revokedAt: new Date() }, /revoked/],
    ['declined', { status: 'DECLINED', declinedAt: new Date() }, /declined/],
    [
      'used',
      { status: 'ACCEPTED', acceptedAt: new Date() },
      /already been used/,
    ],
  ])(
    'rejects %s invitations without touching accounts',
    async (_l, row, message) => {
      const { service, prisma } = setup();
      prisma.adminInvitation.findUnique.mockResolvedValue(invitationRow(row));
      await expect(service.preview(TOKEN)).rejects.toThrow(message);

      prisma.$queryRaw.mockResolvedValueOnce([{ id: 10 }]);
      prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
        invitationRow(row),
      );
      await expect(service.accept(TOKEN, 'Password123')).rejects.toThrow(
        message,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.adminInvitation.update).not.toHaveBeenCalled();
    },
  );

  it('looks the invitation up by the hash of the token', async () => {
    const { service, prisma } = setup();
    prisma.adminInvitation.findUnique.mockResolvedValue(invitationRow());
    const preview = await service.preview(TOKEN);
    expect(argOf(prisma.adminInvitation.findUnique).where).toEqual({
      tokenHash: hashSetupToken(TOKEN),
    });
    expect(preview).toMatchObject({
      email: 'invitee@example.com',
      role: 'PRODUCT_MANAGER',
      existingAccount: false,
    });
    expect(JSON.stringify(preview)).not.toMatch(/tokenHash|passwordHash/);
  });

  it('refuses to upgrade an existing customer through a copy link (not e-mailed)', async () => {
    const { service, prisma } = setup({
      users: {
        'invitee@example.com': { id: 3, role: 'CUSTOMER', isActive: true },
      },
    });
    prisma.adminInvitation.findUnique.mockResolvedValue(invitationRow());
    await expect(service.preview(TOKEN)).rejects.toThrow(ForbiddenException);
    await expect(service.preview(TOKEN)).rejects.toThrow(
      /must be delivered by email/,
    );

    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 10 }])
      .mockResolvedValueOnce([{ id: 3 }]);
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(invitationRow());
    await expect(service.accept(TOKEN, 'Password123')).rejects.toThrow(
      /must be delivered by email/,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.adminInvitation.update).not.toHaveBeenCalled();
    expect(prisma.adminActivityLog.create).not.toHaveBeenCalled();
  });

  it('previews an e-mailed invitation for an existing customer', async () => {
    const { service, prisma } = setup({
      users: {
        'invitee@example.com': { id: 3, role: 'CUSTOMER', isActive: true },
      },
    });
    prisma.adminInvitation.findUnique.mockResolvedValue(
      invitationRow({ deliveredByEmail: true }),
    );
    await expect(service.preview(TOKEN)).resolves.toMatchObject({
      existingAccount: true,
    });
  });

  it('a copy link still works for a brand-new person (no account)', async () => {
    const { service, prisma } = setup();
    prisma.adminInvitation.findUnique.mockResolvedValue(invitationRow());
    await expect(service.preview(TOKEN)).resolves.toMatchObject({
      existingAccount: false,
    });
  });

  it('upgrades an existing customer only on acceptance of an e-mailed link, ending old sessions', async () => {
    const { service, prisma } = setup({
      users: {
        'invitee@example.com': { id: 3, role: 'CUSTOMER', isActive: true },
      },
    });
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 10 }])
      .mockResolvedValueOnce([{ id: 3 }]);
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
      invitationRow({ permissions: ['reports.view'], deliveredByEmail: true }),
    );

    const result = await service.accept(TOKEN, 'Password123');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: expect.objectContaining({
        role: 'PRODUCT_MANAGER',
        permissions: ['reports.view'],
        passwordHash: '$2b$12$hashed-password',
        tokenVersion: { increment: 1 },
        resetPasswordToken: null,
        passwordResetTokenHash: null,
      }) as Row,
    });
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.adminInvitation.update).toHaveBeenCalledWith({
      where: { id: 10 },
      data: {
        status: 'ACCEPTED',
        activeEmail: null,
        acceptedAt: expect.any(Date) as Date,
        acceptedUserId: 3,
      },
    });
    expect(argOf(prisma.adminActivityLog.create).data).toMatchObject({
      actorId: 3,
      action: 'INVITATION_ACCEPTED',
    });
    expect(result).toMatchObject({
      email: 'invitee@example.com',
      role: 'PRODUCT_MANAGER',
    });
    expect(JSON.stringify(result)).not.toMatch(/password/i);
  });

  it('creates a new staff account when none exists', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 10 }])
      .mockResolvedValueOnce([]);
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(invitationRow());
    await service.accept(TOKEN, 'Password123');
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: {
        name: 'Invitee',
        email: 'invitee@example.com',
        passwordHash: '$2b$12$hashed-password',
        role: 'PRODUCT_MANAGER',
        permissions: [],
        isActive: true,
      },
      select: { id: true },
    });
  });

  it.each([
    [
      'already staff',
      { id: 3, role: 'ORDER_MANAGER', isActive: true },
      ConflictException,
    ],
    [
      'a suspended customer',
      { id: 3, role: 'CUSTOMER', isActive: false },
      ForbiddenException,
    ],
  ])('refuses to upgrade %s', async (_label, user, error) => {
    const { service, prisma } = setup({
      users: { 'invitee@example.com': user },
    });
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 10 }])
      .mockResolvedValueOnce([{ id: 3 }]);
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(invitationRow());
    await expect(service.accept(TOKEN, 'Password123')).rejects.toThrow(error);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.adminInvitation.update).not.toHaveBeenCalled();
  });

  it('re-checks the stored grant (a tampered row cannot create a Super Admin)', async () => {
    const { service, prisma } = setup();
    // The grant is checked before the user row is even looked up.
    prisma.$queryRaw.mockResolvedValueOnce([{ id: 10 }]);
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
      invitationRow({ role: 'SUPER_ADMIN' }),
    );
    await expect(service.accept(TOKEN, 'Password123')).rejects.toThrow(
      ForbiddenException,
    );
    prisma.$queryRaw.mockResolvedValueOnce([{ id: 10 }]);
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
      invitationRow({ permissions: ['admin.manage'] }),
    );
    await expect(service.accept(TOKEN, 'Password123')).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('maps a concurrent unique conflict to a safe error', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 10 }])
      .mockResolvedValueOnce([]);
    prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(invitationRow());
    prisma.user.create.mockRejectedValueOnce({ code: 'P2002' });
    await expect(service.accept(TOKEN, 'Password123')).rejects.toThrow(
      ConflictException,
    );
  });
});

describe('AdminInvitationService.list', () => {
  it('reports pending invitations past expiry as EXPIRED and hides token data', async () => {
    const { service, prisma } = setup();
    prisma.adminInvitation.findMany.mockResolvedValue([
      invitationRow({ id: 1 }),
      invitationRow({ id: 2, expiresAt: new Date(Date.now() - 1000) }),
    ]);
    const list = await service.list();
    expect(list.map((entry) => entry.status)).toEqual(['PENDING', 'EXPIRED']);
    const select = argOf(prisma.adminInvitation.findMany).select as Row;
    expect(select).not.toHaveProperty('tokenHash');
    expect(select).not.toHaveProperty('activeEmail');
  });
});

/** Runs fn with NODE_ENV=production, restoring the previous value after. */
async function inProduction(fn: () => Promise<void>) {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    FRONTEND_URL: process.env.FRONTEND_URL,
  };
  process.env.NODE_ENV = 'production';
  process.env.FRONTEND_URL = 'https://shop.example.test';
  try {
    await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

describe('AdminInvitationService in production (email ownership required)', () => {
  const TOKEN = 'B'.repeat(43);
  const input = {
    name: 'Invitee',
    email: 'invitee@example.com',
    role: 'ADMIN',
  };

  it('never returns a copy link when the e-mail could not be sent', async () => {
    await inProduction(async () => {
      for (const options of [
        { sendResult: false },
        { provider: 'disabled' as const },
      ]) {
        const { service } = setup(options);
        const result = await service.invite(OWNER_ID, input);
        expect(result.emailSent).toBe(false);
        expect(result).not.toHaveProperty('setupUrl');
        expect(result).toMatchObject({ requiresEmailDelivery: true });
      }
    });
  });

  it('refuses to preview or accept a link that was not delivered by e-mail, even for a new person', async () => {
    await inProduction(async () => {
      const { service, prisma } = setup();
      prisma.adminInvitation.findUnique.mockResolvedValue(invitationRow());
      await expect(service.preview(TOKEN)).rejects.toThrow(
        /must be delivered by email/,
      );

      prisma.$queryRaw
        .mockResolvedValueOnce([{ id: 10 }])
        .mockResolvedValueOnce([]);
      prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
        invitationRow(),
      );
      await expect(service.accept(TOKEN, 'Password123')).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.adminInvitation.update).not.toHaveBeenCalled();
    });
  });

  it('accepts an e-mailed link for a new person', async () => {
    await inProduction(async () => {
      const { service, prisma } = setup();
      prisma.$queryRaw
        .mockResolvedValueOnce([{ id: 10 }])
        .mockResolvedValueOnce([]);
      prisma.adminInvitation.findUniqueOrThrow.mockResolvedValue(
        invitationRow({ deliveredByEmail: true, role: 'ADMIN' }),
      );
      await service.accept(TOKEN, 'Password123');
      expect(prisma.user.create).toHaveBeenCalledTimes(1);
    });
  });
});

describe('AdminInvitationService.decline', () => {
  const TOKEN = 'C'.repeat(43);

  it('marks a pending invitation declined, by token hash, and audits it', async () => {
    const { service, prisma, audit } = setup();
    prisma.adminInvitation.findUnique.mockResolvedValue(invitationRow());
    await expect(service.decline(TOKEN, '203.0.113.9')).resolves.toEqual({
      declined: true,
    });
    const update = argOf(prisma.adminInvitation.updateMany);
    expect(update.where).toMatchObject({
      id: 10,
      tokenHash: hashSetupToken(TOKEN),
      status: 'PENDING',
    });
    expect(update.data).toMatchObject({
      status: 'DECLINED',
      activeEmail: null,
    });
    expect((update.data as Row).declinedAt).toBeInstanceOf(Date);
    expect(audit.record).toHaveBeenCalledWith(
      null,
      expect.objectContaining({
        action: 'INVITATION_DECLINED',
        targetId: 10,
      }),
    );
    // Declining never touches any account.
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it.each([
    ['unknown', null, /invalid/],
    ['revoked', invitationRow({ status: 'REVOKED' }), /revoked/],
    ['accepted', invitationRow({ status: 'ACCEPTED' }), /already been used/],
    ['declined', invitationRow({ status: 'DECLINED' }), /declined/],
    [
      'expired',
      invitationRow({ expiresAt: new Date(Date.now() - 1000) }),
      /expired/,
    ],
  ])('refuses a %s invitation', async (_l, row, message) => {
    const { service, prisma, audit } = setup();
    prisma.adminInvitation.findUnique.mockResolvedValue(row);
    await expect(service.decline(TOKEN)).rejects.toThrow(message);
    expect(prisma.adminInvitation.updateMany).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('loses a race with a concurrent accept or revoke', async () => {
    const { service, prisma, audit } = setup();
    prisma.adminInvitation.findUnique.mockResolvedValue(invitationRow());
    prisma.adminInvitation.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.decline(TOKEN)).rejects.toThrow(
      /can no longer be declined/,
    );
    expect(audit.record).not.toHaveBeenCalled();
  });
});
