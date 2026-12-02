import {
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';

import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let userModel: {
    findUnique: jest.Mock;
    create: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
  };
  let jwtService: { signAsync: jest.Mock };
  let loginEventModel: { create: jest.Mock };

  beforeEach(async () => {
    userModel = {
      findUnique: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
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

    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 7,
      email: 'customer@example.com',
      role: 'CUSTOMER',
      tv: 3,
    });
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

    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 8,
      email: 'admin@example.com',
      role: 'ADMIN',
      tv: 0,
    });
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
    expect(result.user.permissions).toContain('orders.manage');
    expect(result.user.permissions).not.toContain('team.manage');
  });

  it('keeps forgot and reset password disabled without delivery configuration', () => {
    expect(() => service.forgotPassword()).toThrow(ServiceUnavailableException);
    expect(() => service.resetPassword()).toThrow(ServiceUnavailableException);
    expect(userModel.findFirst).not.toHaveBeenCalled();
    expect(userModel.update).not.toHaveBeenCalled();
  });

  it('changes the authenticated user password after verifying the current password', async () => {
    const passwordHash = await bcrypt.hash('CurrentPass1', 4);
    userModel.findUnique.mockResolvedValue({
      id: 7,
      passwordHash,
    });
    userModel.update.mockResolvedValue({});

    await expect(
      service.changePassword(7, 'CurrentPass1', 'NewStrongPass2'),
    ).resolves.toEqual({ message: 'Password changed successfully' });

    const updateCall = (userModel.update.mock.calls as unknown[][])[0][0] as {
      where: { id: number };
      data: { passwordHash: string };
    };
    expect(updateCall.where).toEqual({ id: 7 });
    expect(
      await bcrypt.compare('NewStrongPass2', updateCall.data.passwordHash),
    ).toBe(true);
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
});
