import { ServiceUnavailableException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import { AdminTeamService } from './admin-team.service';

const MEMBER = {
  id: 7,
  name: 'Asha',
  email: 'asha@example.com',
  phone: null,
  role: 'ADMIN',
  permissions: ['products.view'],
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  resetPasswordExpires: null,
};

type Sent = { to: string; subject: string; text: string };

function setup(provider: string, sendResult = true) {
  const update = jest.fn((args: { data: { resetPasswordExpires: Date } }) =>
    Promise.resolve({
      ...MEMBER,
      resetPasswordExpires: args.data.resetPasswordExpires,
    }),
  );
  const updateMany = jest.fn(() => Promise.resolve({ count: 1 }));
  const prisma = {
    user: {
      findUnique: jest.fn(() => Promise.resolve(MEMBER)),
      update,
      updateMany,
    },
  };
  const record = jest.fn(() => Promise.resolve());
  const sent: Sent[] = [];
  const mail = {
    provider,
    send: jest.fn((message: Sent) => {
      sent.push(message);
      return Promise.resolve(sendResult);
    }),
  };
  const service = new AdminTeamService(
    prisma as unknown as PrismaService,
    { record } as unknown as AuditService,
    mail as unknown as MailService,
  );
  return { service, update, updateMany, record, mail, sent };
}

function withNodeEnv<T>(value: string | undefined, fn: () => Promise<T>) {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    FRONTEND_URL: process.env.FRONTEND_URL,
  };
  if (value === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = value;
  process.env.FRONTEND_URL = 'https://shop.example.com';
  return fn().finally(() => {
    for (const [key, old] of Object.entries(previous)) {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    }
  });
}

describe('AdminTeamService.reissueInvite', () => {
  it('returns a copy link only in local development and tests', async () => {
    const { service, mail } = setup('log');
    const result = await service.reissueInvite(1, MEMBER.id);
    expect(result.emailSent).toBe(false);
    expect(result.setupUrl).toMatch(/\/admin\/setup-account#token=/);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it.each([['production'], ['staging'], [undefined]])(
    'with NODE_ENV=%s it e-mails the link and never returns it',
    (nodeEnv) =>
      withNodeEnv(nodeEnv, async () => {
        const { service, sent, record } = setup('resend');
        const result = await service.reissueInvite(1, MEMBER.id, '10.0.0.1');
        expect(result).not.toHaveProperty('setupUrl');
        expect(result.emailSent).toBe(true);
        expect(sent).toHaveLength(1);
        expect(sent[0].to).toBe(MEMBER.email);
        expect(sent[0].text).toMatch(
          /https:\/\/shop\.example\.com\/admin\/setup-account#token=/,
        );
        expect(record).toHaveBeenCalledWith(
          1,
          expect.objectContaining({
            action: 'TEAM_MEMBER_SETUP_LINK_REISSUED',
            details: { delivery: 'email' },
          }),
        );
      }),
  );

  it('refuses without changing anything when e-mail is not configured', () =>
    withNodeEnv('production', async () => {
      const { service, update, record } = setup('disabled');
      await expect(service.reissueInvite(1, MEMBER.id)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(update).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
    }));

  it('clears only the new token when the e-mail fails', () =>
    withNodeEnv('production', async () => {
      const { service, updateMany, record } = setup('resend', false);
      await expect(service.reissueInvite(1, MEMBER.id)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(updateMany).toHaveBeenCalledWith({
        where: {
          id: MEMBER.id,
          resetPasswordToken: expect.any(String) as unknown,
        },
        data: { resetPasswordToken: null, resetPasswordExpires: null },
      });
      expect(record).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ action: 'TEAM_MEMBER_SETUP_EMAIL_FAILED' }),
      );
    }));
});
