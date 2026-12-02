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

  beforeEach(async () => {
    userModel = {
      findUnique: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    };
    jwtService = { signAsync: jest.fn().mockResolvedValue('signed-token') };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: { user: userModel } },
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

    const createCall = userModel.create.mock.calls[0][0];
    expect(createCall.data.email).toBe('customer@example.com');
    expect(createCall.data.name).toBe('Customer');
    expect(createCall.data.role).toBe('CUSTOMER');
    expect(await bcrypt.compare('StrongPass1', createCall.data.passwordHash)).toBe(
      true,
    );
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
    });

    const result = await service.login({
      email: ' CUSTOMER@EXAMPLE.COM ',
      password: 'StrongPass1',
    });

    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 7,
      email: 'customer@example.com',
      role: 'CUSTOMER',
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
    });

    const result = await service.adminLogin({
      email: 'admin@example.com',
      password: 'StrongPass1',
    });

    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: 8,
      email: 'admin@example.com',
      role: 'ADMIN',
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

    await expect(service.getCurrentUser(7)).resolves.toEqual(currentUser);
    expect(userModel.findUnique).toHaveBeenCalledWith({
      where: { id: 7 },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    });
  });

  it('keeps forgot and reset password disabled without delivery configuration', () => {
    expect(() => service.forgotPassword()).toThrow(
      ServiceUnavailableException,
    );
    expect(() => service.resetPassword()).toThrow(
      ServiceUnavailableException,
    );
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

    const updateCall = userModel.update.mock.calls[0][0];
    expect(updateCall.where).toEqual({ id: 7 });
    expect(
      await bcrypt.compare('NewStrongPass2', updateCall.data.passwordHash),
    ).toBe(true);
  });
});
