import 'reflect-metadata';

import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { CreateCustomOrderDto } from './dto/create-custom-order.dto';
import { CustomOrdersController } from './custom-orders.controller';
import { CustomOrdersService } from './custom-orders.service';

describe('CustomOrdersController', () => {
  let controller: CustomOrdersController;
  const customOrdersService = {
    createCustomOrder: jest.fn(),
    getMyCustomOrders: jest.fn(),
    getAllCustomOrders: jest.fn(),
    getCustomOrder: jest.fn(),
    updateCustomOrderStatus: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CustomOrdersController],
      providers: [
        { provide: CustomOrdersService, useValue: customOrdersService },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CustomOrdersController>(CustomOrdersController);
  });

  it('uses the verified JWT subject for customer order retrieval', async () => {
    const request = {
      user: { sub: 8, id: 99 },
    } as Request & { user: { sub: number; id: number } };

    await controller.getMyCustomOrders(request);

    expect(customOrdersService.getMyCustomOrders).toHaveBeenCalledWith(8);
  });

  it('uses the verified JWT subject when creating a custom order', async () => {
    const request = {
      user: { sub: 8, id: 99 },
    } as Request & { user: { sub: number; id: number } };
    const dto = new CreateCustomOrderDto();

    await controller.createCustomOrder(request, dto);

    expect(customOrdersService.createCustomOrder).toHaveBeenCalledWith(8, dto);
  });

  it('passes the acting staff member and IP to the status update', async () => {
    const request = {
      user: { sub: 5 },
      ip: '203.0.113.9',
    } as unknown as Parameters<typeof controller.updateCustomOrderStatus>[0];

    await controller.updateCustomOrderStatus(request, 21, {
      status: 'ACCEPTED',
    });

    expect(customOrdersService.updateCustomOrderStatus).toHaveBeenCalledWith(
      21,
      'ACCEPTED',
      { actorId: 5, ipAddress: '203.0.113.9' },
    );
  });

  it('requires ADMIN for administrative custom-order routes', () => {
    for (const handler of [
      CustomOrdersController.prototype.getAllCustomOrders,
      CustomOrdersController.prototype.getCustomOrder,
      CustomOrdersController.prototype.updateCustomOrderStatus,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    }
  });
});
