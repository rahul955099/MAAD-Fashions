import { UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';

describe('OrdersController', () => {
  let controller: OrdersController;
  const ordersService = {
    createOrder: jest.fn(),
    getAllOrders: jest.fn(),
    getMyOrders: jest.fn(),
    updateOrderStatus: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const builder = Test.createTestingModule({
      controllers: [OrdersController],
      providers: [{ provide: OrdersService, useValue: ordersService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true });
    const module: TestingModule = await builder.compile();

    controller = module.get<OrdersController>(OrdersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('uses the verified JWT subject for customer order history', async () => {
    const request = {
      user: { sub: 7, id: 99 },
    } as Request & { user: { sub: number; id: number } };

    await controller.getMyOrders(request);

    expect(ordersService.getMyOrders).toHaveBeenCalledWith(7);
  });

  it('associates new orders with the verified JWT subject', async () => {
    const request = {
      user: { sub: 7, id: 99 },
    } as Request & { user: { sub: number; id: number } };
    const data: CreateOrderDto = {
      customer: {
        name: 'Customer',
        email: 'customer@example.com',
        phone: '1234567890',
        address: '1 Main Street',
        city: 'City',
        state: 'State',
        pincode: '12345',
      },
      items: [{ id: 8, quantity: 1 }],
      paymentMethod: 'COD',
    };

    await controller.createOrder(request, data);

    expect(ordersService.createOrder).toHaveBeenCalledWith(7, data);
  });

  it('rejects customer requests without a valid JWT subject', async () => {
    const request = { user: { sub: 0 } } as Request & {
      user: { sub: number };
    };

    await expect(controller.getMyOrders(request)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(ordersService.getMyOrders).not.toHaveBeenCalled();
  });

  it('restricts admin order operations to the ADMIN role', () => {
    const getAllOrders = OrdersController.prototype.getAllOrders;
    const updateOrderStatus = OrdersController.prototype.updateOrderStatus;

    expect(Reflect.getMetadata(GUARDS_METADATA, getAllOrders)).toEqual([
      JwtAuthGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, getAllOrders)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata(GUARDS_METADATA, updateOrderStatus)).toEqual([
      JwtAuthGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, updateOrderStatus)).toEqual([
      'ADMIN',
    ]);
  });
});
