import 'reflect-metadata';

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';

import { CustomOrderStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomOrderDto } from './dto/create-custom-order.dto';
import {
  CUSTOM_ORDER_STATUS_TRANSITIONS,
  CustomOrdersService,
} from './custom-orders.service';

describe('CustomOrdersService', () => {
  let service: CustomOrdersService;
  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
    customOrder: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      updateMany: jest.fn(),
    },
    adminActivityLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue({ id: 8 });
    prisma.customOrder.create.mockResolvedValue({ id: 21 });
    prisma.customOrder.findMany.mockResolvedValue([]);
    prisma.customOrder.findUnique.mockResolvedValue({
      id: 21,
      status: CustomOrderStatus.PENDING,
    });
    prisma.customOrder.updateMany.mockResolvedValue({ count: 1 });
    prisma.customOrder.findUniqueOrThrow.mockResolvedValue({ id: 21 });
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof prisma) => unknown) => callback(prisma),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomOrdersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<CustomOrdersService>(CustomOrdersService);
  });

  function customOrderData(overrides: Record<string, unknown> = {}) {
    return plainToInstance(CreateCustomOrderDto, {
      description: 'Custom dress request',
      dressType: 'Frock',
      fabric: 'Cotton',
      ...overrides,
    });
  }

  it('creates a custom order owned by the authenticated user', async () => {
    const result = await service.createCustomOrder(8, customOrderData());
    const createArgs = prisma.customOrder.create.mock.calls[0][0];

    expect(result).toEqual({ id: 21 });
    expect(createArgs.data).toMatchObject({
      userId: 8,
      status: CustomOrderStatus.PENDING,
      description: 'Custom dress request',
      dressType: 'Frock',
      fabric: 'Cotton',
    });
    expect(createArgs.data.orderNumber).toMatch(/^CUSTOM-[A-F0-9]{12}$/);
    expect(createArgs.include.user.select).not.toHaveProperty('passwordHash');
  });

  it('rejects missing dress details before database access', async () => {
    await expect(
      service.createCustomOrder(
        8,
        customOrderData({ description: '  ', dressType: '  ' }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.customOrder.create).not.toHaveBeenCalled();
  });

  it('rejects invalid customer IDs', async () => {
    await expect(
      service.createCustomOrder(0, customOrderData()),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('returns only the authenticated customer’s custom orders', async () => {
    await service.getMyCustomOrders(8);

    expect(prisma.customOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 8 } }),
    );
  });

  it('returns not found for a missing custom order', async () => {
    prisma.customOrder.findUnique.mockResolvedValue(null);

    await expect(service.getCustomOrder(404)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('updates the status only if nobody changed it since it was read', async () => {
    await service.updateCustomOrderStatus(21, CustomOrderStatus.REVIEWING);

    expect(prisma.customOrder.updateMany).toHaveBeenCalledWith({
      where: { id: 21, status: CustomOrderStatus.PENDING },
      data: { status: CustomOrderStatus.REVIEWING },
    });
  });

  it('reports a simultaneous change as a conflict and audits nothing', async () => {
    prisma.customOrder.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateCustomOrderStatus(21, CustomOrderStatus.REVIEWING, {
        actorId: 5,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.adminActivityLog.create).not.toHaveBeenCalled();
  });

  describe('status rules (Completed and Cancelled are final)', () => {
    const S = CustomOrderStatus;
    const allowed: [CustomOrderStatus, CustomOrderStatus][] = [
      [S.PENDING, S.REVIEWING],
      [S.PENDING, S.CANCELLED],
      [S.REVIEWING, S.ACCEPTED],
      [S.REVIEWING, S.CANCELLED],
      [S.ACCEPTED, S.IN_PROGRESS],
      [S.ACCEPTED, S.CANCELLED],
      [S.IN_PROGRESS, S.COMPLETED],
      [S.IN_PROGRESS, S.CANCELLED],
    ];
    const key = ([from, to]: [string, string]) => `${from}>${to}`;
    const allowedKeys = new Set(allowed.map(key));
    const everyPair = Object.values(S).flatMap((from) =>
      Object.values(S)
        .filter((to) => to !== from)
        .map((to): [CustomOrderStatus, CustomOrderStatus] => [from, to]),
    );

    it('the table holds exactly the approved moves', () => {
      const table = Object.entries(CUSTOM_ORDER_STATUS_TRANSITIONS).flatMap(
        ([from, next]) => next.map((to) => `${from}>${to}`),
      );
      expect(new Set(table)).toEqual(allowedKeys);
    });

    it.each(allowed)('allows %s -> %s', async (from, to) => {
      prisma.customOrder.findUnique.mockResolvedValue({ id: 21, status: from });

      await service.updateCustomOrderStatus(21, to);
      expect(prisma.customOrder.updateMany).toHaveBeenCalledTimes(1);
    });

    it.each(everyPair.filter((pair) => !allowedKeys.has(key(pair))))(
      'refuses %s -> %s without changing anything',
      async (from, to) => {
        prisma.customOrder.findUnique.mockResolvedValue({
          id: 21,
          status: from,
        });

        await expect(
          service.updateCustomOrderStatus(21, to, { actorId: 5 }),
        ).rejects.toThrow(`Custom order cannot move from ${from} to ${to}.`);
        expect(prisma.customOrder.updateMany).not.toHaveBeenCalled();
        expect(prisma.adminActivityLog.create).not.toHaveBeenCalled();
      },
    );

    it.each([S.COMPLETED, S.CANCELLED])(
      '%s is final: nothing can reopen it',
      (status) => {
        expect(CUSTOM_ORDER_STATUS_TRANSITIONS[status]).toEqual([]);
      },
    );
  });

  it('audits a staff status change in the same transaction', async () => {
    await service.updateCustomOrderStatus(21, CustomOrderStatus.REVIEWING, {
      actorId: 5,
      ipAddress: '203.0.113.9',
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.adminActivityLog.create).toHaveBeenCalledWith({
      data: {
        actorId: 5,
        action: 'CUSTOM_ORDER_STATUS_UPDATED',
        targetType: 'CustomOrder',
        targetId: '21',
        details: {
          from: CustomOrderStatus.PENDING,
          to: CustomOrderStatus.REVIEWING,
        },
        ipAddress: '203.0.113.9',
      },
    });
  });

  it('writes no audit entry when the status does not change', async () => {
    await service.updateCustomOrderStatus(21, CustomOrderStatus.PENDING, {
      actorId: 5,
    });

    expect(prisma.adminActivityLog.create).not.toHaveBeenCalled();
  });

  it('writes nothing for a missing custom order', async () => {
    prisma.customOrder.findUnique.mockResolvedValue(null);

    await expect(
      service.updateCustomOrderStatus(404, CustomOrderStatus.ACCEPTED, {
        actorId: 5,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.customOrder.updateMany).not.toHaveBeenCalled();
    expect(prisma.adminActivityLog.create).not.toHaveBeenCalled();
  });

  it('rejects invalid status-update IDs before database access', async () => {
    await expect(
      service.updateCustomOrderStatus(0, CustomOrderStatus.REVIEWING),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.customOrder.findUnique).not.toHaveBeenCalled();
  });
});
