import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { AdminService } from './admin.service';

describe('AdminService', () => {
  let service: AdminService;
  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [AdminService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<AdminService>(AdminService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('loads only the name and role for the authenticated admin', async () => {
    const admin = { name: 'Admin', role: 'ADMIN' };
    prisma.user.findUnique.mockResolvedValue(admin);

    await expect(service.getAdminName(8)).resolves.toBe('Admin');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 8 },
      select: {
        name: true,
        role: true,
      },
    });
  });

  it.each(['SUPER_ADMIN', 'ADMIN'])(
    'accepts the %s team role',
    async (role) => {
      prisma.user.findUnique.mockResolvedValue({ name: 'Team', role });
      await expect(service.getAdminName(8)).resolves.toBe('Team');
    },
  );

  it.each(['PRODUCT_MANAGER', 'CUSTOMER_SUPPORT', 'CUSTOMER'])(
    'rejects the retired or non-staff role %s',
    async (role) => {
      prisma.user.findUnique.mockResolvedValue({ name: 'Old', role });
      await expect(service.getAdminName(8)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    },
  );

  it('rejects a missing admin account', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.getAdminName(8)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an account that no longer has the admin role', async () => {
    prisma.user.findUnique.mockResolvedValue({
      name: 'Former Admin',
      role: 'CUSTOMER',
    });

    await expect(service.getAdminName(8)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
