import { Test, TestingModule } from '@nestjs/testing';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

describe('AdminController', () => {
  let controller: AdminController;
  const adminService = {
    getAdminName: jest.fn(),
    getDashboardStats: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    adminService.getAdminName.mockResolvedValue('Admin');
    adminService.getDashboardStats.mockResolvedValue({ orders: 0 });

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminController],
      providers: [{ provide: AdminService, useValue: adminService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AdminController>(AdminController);
  });

  it('loads the dashboard name without adding it to JWT claims', async () => {
    const result = await controller.dashboard({
      user: {
        sub: 8,
        email: 'admin@example.com',
        role: 'ADMIN',
        permissions: ['dashboard.view', 'finance.view'],
      },
    });

    expect(adminService.getAdminName).toHaveBeenCalledWith(8);
    expect(result.admin).toEqual({
      id: 8,
      name: 'Admin',
      email: 'admin@example.com',
      role: 'ADMIN',
      permissions: ['dashboard.view', 'finance.view'],
    });
  });

  it('hides revenue from staff without finance.view', async () => {
    const result = await controller.dashboard({
      user: {
        sub: 9,
        email: 'pm@example.com',
        role: 'PRODUCT_MANAGER',
        permissions: ['dashboard.view', 'products.manage'],
      },
    });

    expect(result.stats).toHaveProperty('totalSales', null);
  });
});
