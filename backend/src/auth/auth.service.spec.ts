import {
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';

import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { AuthService, sessionLifetime } from './auth.service';
import { STAFF_ROLES } from './permissions';
import { hashSetupToken } from './setup-token';

describe('AuthService', () => {
  let service: AuthService;
  let userModel: {
    findUnique: jest.Mock;
    create: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock };
  let mail: { isConfigured: jest.Mock; send: jest.Mock };
  let loginEventModel: { create: jest.Mock };

  beforeEach(async () => {
    userModel = {
      findUnique: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    };
    mail = {
      isConfigured: jest.fn().mockReturnValue(true),
      send: jest.fn().mockResolvedValue(true),
    };
    jwtService = { signAsync: jest.fn().mockResolvedValue('signed-token') };
    loginEventModel = { create: jest.fn().mockResolvedValue({}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: { user: userModel, loginEvent: loginEventModel },
        },
        { provide: JwtService, useValue: jwtService },
        { provide: MailService, useValue: mail },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('registers a customer with a normalized email and a password hash', async () => {
    const createdUser = {
      id: 1,
      name: 'Customer',
      email: 'customer@example.com',
      phone: null,
      role: 'CUSTOMER',
      createdAt: new Date(),
    };
    userModel.findUnique.mockResolvedValue(null);
    userModel.create.mockResolvedValue(createdUser);

    const result = await service.register({
      name: ' Customer ',
      email: ' CUSTOMER@EXAMPLE.COM ',
      password: 'StrongPass1',
    });

    const createCall = (userModel.create.mock.calls as unknown[][])[0][0] as {
      data: { email: string; name: string; role: string; passwordHash: string };
    };
    expect(createCall.data.email).toBe('customer@example.com');
    expect(createCall.data.name).toBe('Customer');
    expect(createCall.data.role).toBe('CUSTOMER');
    expect(
      await bcrypt.compare('StrongPass1', createCall.data.passwordHash),
    ).toBe(true);
    expect(result.user).toEqual(createdUser);
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('rejects registration when the email is already in use', async () => {
    userModel.findUnique.mockResolvedValue({ id: 1 });

    await expect(
      service.register({
        name: 'Customer',
        email: 'customer@example.com',
        password: 'StrongPass1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(userModel.create).not.toHaveBeenCalled();
  });

  it('returns a token and safe user fields after a valid login', async () => {
    const passwordHash = await bcrypt.hash('StrongPass1', 4);
    userModel.findUnique.mockResolvedValue({
      id: 7,
      name: 'Customer',
      email: 'customer@example.com',
      phone: null,
      role: 'CUSTOMER',
      passwordHash,
      isActive: true,
      tokenVersion: 3,
      permissions: [],
    });

    const result = await service.login({
      email: ' CUSTOMER@EXAMPLE.COM ',
      password: 'StrongPass1',
    });

    expect(jwtService.signAsync).toHaveBeenCalledWith(
      {
        sub: 7,
        email: 'customer@example.com',
        role: 'CUSTOMER',
        tv: 3,
      },
      { expiresIn: '7d' },
    );
    expect(loginEventModel.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 7, success: true }) as unknown,
    });
    expect(result.accessToken).toBe('signed-token');
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('rejects an incorrect password without issuing a token', async () => {
    const passwordHash = await bcrypt.hash('DifferentPass1', 4);
    userModel.findUnique.mockResolvedValue({
      id: 7,
      email: 'customer@example.com',
      passwordHash,
      role: 'CUSTOMER',
    });

    await expect(
      service.login({
        email: 'customer@example.com',
        password: 'WrongPass1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('issues an admin-role token for a valid admin login', async () => {
    const passwordHash = await bcrypt.hash('StrongPass1', 4);
    userModel.findUnique.mockResolvedValue({
      id: 8,
      name: 'Admin',
      email: 'admin@example.com',
      phone: null,
      role: 'ADMIN',
      passwordHash,
      isActive: true,
      tokenVersion: 0,
      permissions: [],
    });

    const result = await service.adminLogin({
      email: 'admin@example.com',
      password: 'StrongPass1',
    });

    expect(jwtService.signAsync).toHaveBeenCalledWith(
      {
        sub: 8,
        email: 'admin@example.com',
        role: 'ADMIN',
        tv: 0,
      },
      { expiresIn: '12h' },
    );
    expect(result.user.role).toBe('ADMIN');
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('does not allow a customer to use admin login', async () => {
    const passwordHash = await bcrypt.hash('StrongPass1', 4);
    userModel.findUnique.mockResolvedValue({
      id: 7,
      email: 'customer@example.com',
      passwordHash,
      role: 'CUSTOMER',
    });

    await expect(
      service.adminLogin({
        email: 'customer@example.com',
        password: 'StrongPass1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwtService.signAsync).not.toHaveBeenCalled();
  });

  it('returns only public fields for the current user', async () => {
    const currentUser = {
      id: 7,
      name: 'Customer',
      email: 'customer@example.com',
      phone: null,
      role: 'CUSTOMER',
      createdAt: new Date(),
    };
    userModel.findUnique.mockResolvedValue(currentUser);

    await expect(service.getCurrentUser(7)).resolves.toEqual({
      ...currentUser,
      permissions: [],
    });
    expect(userModel.findUnique).toHaveBeenCalledWith({
      where: { id: 7 },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        permissions: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
  });

  it('refuses suspended accounts and records the failed attempt', async () => {
    const passwordHash = await bcrypt.hash('StrongPass1', 4);
    userModel.findUnique.mockResolvedValue({
      id: 9,
      email: 'staff@example.com',
      passwordHash,
      role: 'ORDER_MANAGER',
      isActive: false,
      tokenVersion: 0,
      permissions: [],
    });

    await expect(
      service.adminLogin({
        email: 'staff@example.com',
        password: 'StrongPass1',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwtService.signAsync).not.toHaveBeenCalled();
    expect(loginEventModel.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 9,
        success: false,
        reason: 'suspended',
      }) as unknown,
    });
  });

  it('lets active team roles use admin login with their permissions', async () => {
    const passwordHash = await bcrypt.hash('StrongPass1', 4);
    userModel.findUnique.mockResolvedValue({
      id: 10,
      name: 'Orders',
      email: 'orders@example.com',
      phone: null,
      passwordHash,
      role: 'ORDER_MANAGER',
      isActive: true,
      tokenVersion: 1,
      permissions: [],
    });

    const result = await service.adminLogin({
      email: 'orders@example.com',
      password: 'StrongPass1',
    });
    expect(result.user.role).toBe('ORDER_MANAGER');
    expect(result.user.permissions).toContain('orders.update');
    expect(result.user.permissions).not.toContain('admin.manage');
  });

  it('keeps forgot password disabled when no e-mail provider is configured', async () => {
    mail.isConfigured.mockReturnValue(false);
    await expect(
      service.forgotPassword('customer@example.com'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(userModel.findUnique).not.toHaveBeenCalled();
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('stores only a hash of the reset token and e-mails the link', async () => {
    userModel.findUnique.mockResolvedValue({
      id: 4,
      name: 'Asha',
      email: 'asha@example.com',
      isActive: true,
    });
    userModel.update.mockResolvedValue({});

    const result = await service.forgotPassword(' Asha@Example.com ');
    expect(result).toEqual({
      message:
        'If an account exists with this email, password reset instructions have been sent.',
    });
    expect(JSON.stringify(result)).not.toMatch(/token/i);

    const update = (userModel.update.mock.calls as unknown[][])[0][0] as {
      data: Record<string, unknown> & {
        passwordResetTokenHash: string;
        passwordResetExpiresAt: Date;
      };
    };
    const sent = (mail.send.mock.calls as unknown[][])[0][0] as {
      to: string;
      text: string;
    };
    const token = /#token=([a-f0-9]{64})/.exec(sent.text)?.[1] ?? '';
    expect(sent.to).toBe('asha@example.com');
    expect(token).toHaveLength(64);
    expect(update.data.passwordResetTokenHash).toBe(hashSetupToken(token));
    expect(update.data.passwordResetTokenHash).not.toBe(token);
    // Never touches the setup / invitation token columns.
    expect(update.data).not.toHaveProperty('resetPasswordToken');
    expect(update.data).not.toHaveProperty('resetPasswordExpires');
    const minutes =
      (update.data.passwordResetExpiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it('answers the same for unknown and suspended accounts without sending mail', async () => {
    userModel.findUnique.mockResolvedValueOnce(null);
    userModel.findUnique.mockResolvedValueOnce({
      id: 5,
      name: 'S',
      email: 's@example.com',
      isActive: false,
    });
    const unknown = await service.forgotPassword('nobody@example.com');
    const suspended = await service.forgotPassword('s@example.com');
    expect(unknown).toEqual(suspended);
    expect(userModel.update).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('resets the password once, clears the token and ends every session', async () => {
    const token = 'b'.repeat(64);
    userModel.findFirst.mockResolvedValue({ id: 4, isActive: true });
    userModel.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      service.resetPassword(token, 'BrandNewPass3'),
    ).resolves.toEqual({
      message: 'Your password has been reset. You can now sign in.',
    });

    const lookup = (userModel.findFirst.mock.calls as unknown[][])[0][0] as {
      where: Record<string, unknown>;
    };
    expect(lookup.where).toEqual({
      passwordResetTokenHash: hashSetupToken(token),
      passwordResetExpiresAt: { gt: expect.any(Date) as unknown },
    });
    const update = (userModel.updateMany.mock.calls as unknown[][])[0][0] as {
      where: Record<string, unknown>;
      data: Record<string, unknown> & { passwordHash: string };
    };
    expect(update.where).toEqual({
      id: 4,
      passwordResetTokenHash: hashSetupToken(token),
      passwordResetExpiresAt: { gt: expect.any(Date) as unknown },
    });
    expect(update.data.passwordResetTokenHash).toBeNull();
    expect(update.data.passwordResetExpiresAt).toBeNull();
    // A pending invitation is not consumed by a password reset.
    expect(update.data).not.toHaveProperty('resetPasswordToken');
    expect(update.data.tokenVersion).toEqual({ increment: 1 });
    expect(
      await bcrypt.compare('BrandNewPass3', update.data.passwordHash),
    ).toBe(true);
  });

  it('refuses an unknown, expired or already used reset token', async () => {
    userModel.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.resetPassword('c'.repeat(64), 'BrandNewPass3'),
    ).rejects.toThrow(/invalid or has expired/);

    userModel.findFirst.mockResolvedValueOnce({ id: 4, isActive: true });
    userModel.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.resetPassword('c'.repeat(64), 'BrandNewPass3'),
    ).rejects.toThrow(/invalid or has expired/);
  });

  it('changes the authenticated user password after verifying the current password', async () => {
    const passwordHash = await bcrypt.hash('CurrentPass1', 4);
    userModel.findUnique.mockResolvedValue({
      id: 7,
      passwordHash,
    });
    userModel.update.mockResolvedValue({
      id: 7,
      email: 'c@example.com',
      role: 'CUSTOMER',
      tokenVersion: 3,
    });

    await expect(
      service.changePassword(7, 'CurrentPass1', 'NewStrongPass2'),
    ).resolves.toEqual({
      message: 'Password changed successfully',
      accessToken: 'signed-token',
    });

    const updateCall = (userModel.update.mock.calls as unknown[][])[0][0] as {
      where: { id: number };
      data: { passwordHash: string; tokenVersion: unknown };
    };
    expect(updateCall.where).toEqual({ id: 7 });
    // Other sessions end; the new token carries the new version.
    expect(updateCall.data.tokenVersion).toEqual({ increment: 1 });
    expect(jwtService.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 7, tv: 3 }),
      { expiresIn: expect.stringMatching(/^(7d|12h)$/) as unknown },
    );
    expect(
      await bcrypt.compare('NewStrongPass2', updateCall.data.passwordHash),
    ).toBe(true);
  });

  it('accepts setup links only for team accounts and cancels pending reset links', async () => {
    (
      service as unknown as { prisma: { adminActivityLog: unknown } }
    ).prisma.adminActivityLog = { create: jest.fn().mockResolvedValue({}) };
    userModel.findFirst.mockResolvedValue({
      id: 9,
      email: 'pm@example.com',
      role: 'PRODUCT_MANAGER',
      isActive: true,
    });
    userModel.update.mockResolvedValue({});

    await service.completeAccountSetup('c'.repeat(43), 'NewStrongPass2');

    const lookup = (userModel.findFirst.mock.calls as unknown[][])[0][0] as {
      where: Record<string, unknown>;
    };
    expect(lookup.where).toMatchObject({
      resetPasswordToken: hashSetupToken('c'.repeat(43)),
      role: { not: 'CUSTOMER' },
    });
    const update = (userModel.update.mock.calls as unknown[][])[0][0] as {
      data: Record<string, unknown>;
    };
    expect(update.data).toMatchObject({
      resetPasswordToken: null,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
    });
  });

  it('completes account setup once and records the request IP in the audit log', async () => {
    const activityModel = { create: jest.fn().mockResolvedValue({}) };
    (
      service as unknown as { prisma: { adminActivityLog: unknown } }
    ).prisma.adminActivityLog = activityModel;
    userModel.findFirst.mockResolvedValue({
      id: 9,
      email: 'pm@example.com',
      role: 'PRODUCT_MANAGER',
      isActive: true,
    });
    userModel.update.mockResolvedValue({});

    await expect(
      service.completeAccountSetup('a'.repeat(43), 'NewStrongPass2', {
        ipAddress: '203.0.113.9',
      }),
    ).resolves.toMatchObject({ email: 'pm@example.com' });

    const update = (userModel.update.mock.calls as unknown[][])[0][0] as {
      data: { resetPasswordToken: null; tokenVersion: unknown };
    };
    expect(update.data.resetPasswordToken).toBeNull();
    expect(update.data.tokenVersion).toEqual({ increment: 1 });
    expect(activityModel.create).toHaveBeenCalledWith({
      data: {
        actorId: 9,
        action: 'ACCOUNT_SETUP_COMPLETED',
        targetType: 'User',
        targetId: '9',
        ipAddress: '203.0.113.9',
      },
    });
  });

  describe('session lifetime and logout', () => {
    async function signInAs(role: string) {
      const passwordHash = await bcrypt.hash('StrongPass1', 4);
      userModel.findUnique.mockResolvedValue({
        id: 30,
        name: 'Someone',
        email: 'someone@example.com',
        phone: null,
        role,
        passwordHash,
        isActive: true,
        tokenVersion: 2,
        permissions: [],
      });
    }
    const lifetime = () =>
      (jwtService.signAsync.mock.calls as unknown[][])[0][1] as {
        expiresIn: string;
      };

    it.each(STAFF_ROLES)('%s sessions last 12 hours', async (role) => {
      await signInAs(role);
      await service.adminLogin({
        email: 'someone@example.com',
        password: 'StrongPass1',
      });
      expect(lifetime()).toEqual({ expiresIn: '12h' });
    });

    it('a staff member signing in on the shop page also gets 12 hours', async () => {
      await signInAs('ORDER_MANAGER');
      await service.login({
        email: 'someone@example.com',
        password: 'StrongPass1',
      });
      expect(lifetime()).toEqual({ expiresIn: '12h' });
    });

    it('customer sessions stay at 7 days', () => {
      expect(sessionLifetime('CUSTOMER')).toBe('7d');
      expect(sessionLifetime(undefined)).toBe('7d');
      expect(sessionLifetime('SUPER_ADMIN')).toBe('12h');
    });

    it('staff logout ends the sign-in on every device', async () => {
      userModel.findUnique.mockResolvedValue({ role: 'PRODUCT_MANAGER' });
      userModel.update.mockResolvedValue({});

      await expect(service.logout(30)).resolves.toEqual({
        message: 'Signed out on all devices.',
        allDevices: true,
      });
      expect(userModel.update).toHaveBeenCalledWith({
        where: { id: 30 },
        data: { tokenVersion: { increment: 1 } },
      });
    });

    it('customer logout changes nothing on the server', async () => {
      userModel.findUnique.mockResolvedValue({ role: 'CUSTOMER' });

      await expect(service.logout(7)).resolves.toEqual({
        message: 'Signed out.',
        allDevices: false,
      });
      expect(userModel.update).not.toHaveBeenCalled();
    });

    it('logout of an account that no longer exists is refused', async () => {
      userModel.findUnique.mockResolvedValue(null);

      await expect(service.logout(99)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(userModel.update).not.toHaveBeenCalled();
    });
  });
});
