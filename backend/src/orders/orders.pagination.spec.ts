import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { OrdersService } from './orders.service';

// Typed access to the first Prisma query a mock received.
function firstQuery(mock: jest.Mock): Record<string, unknown> {
  const calls = mock.mock.calls as unknown[][];
  return calls[0][0] as Record<string, unknown>;
}

describe('OrdersService admin list pagination', () => {
  let service: OrdersService;
  const prisma = {
    order: {
      findMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
  };
  const zeroCounts = {
    PENDING: 0,
    CONFIRMED: 0,
    PROCESSING: 0,
    SHIPPED: 0,
    DELIVERED: 0,
    CANCELLED: 0,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.order.findMany.mockResolvedValue([{ id: 10 }]);
    prisma.order.count.mockResolvedValue(1);
    prisma.order.groupBy.mockResolvedValue([]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        OrdersService,
        MailService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(OrdersService);
  });

  it('returns the original array and query when no pagination is requested', async () => {
    await expect(service.getAllOrders()).resolves.toEqual([{ id: 10 }]);

    const query = firstQuery(prisma.order.findMany);
    expect(query).not.toHaveProperty('where');
    expect(query).not.toHaveProperty('skip');
    expect(query.orderBy).toEqual({ createdAt: 'desc' });
    expect(query.include).toMatchObject({
      user: { select: { id: true, name: true, email: true, phone: true } },
      payment: true,
    });
    expect(prisma.order.count).not.toHaveBeenCalled();
  });

  it('returns a paginated envelope with totals', async () => {
    prisma.order.count.mockResolvedValue(45);

    const result = await service.getAllOrders({ page: '2', limit: '20' });

    expect(result).toMatchObject({
      page: 2,
      limit: 20,
      total: 45,
      totalPages: 3,
    });
    const query = firstQuery(prisma.order.findMany);
    expect(query.skip).toBe(20);
    expect(query.take).toBe(20);
  });

  it('combines status and search filters with pagination', async () => {
    await service.getAllOrders({
      page: '1',
      limit: '10',
      status: 'pending',
      search: 'MAAD-1',
    });

    const where = firstQuery(prisma.order.findMany).where;
    expect(where).toEqual({
      AND: [
        { status: 'PENDING' },
        {
          OR: [
            { orderNumber: { contains: 'MAAD-1', mode: 'insensitive' } },
            { shippingName: { contains: 'MAAD-1', mode: 'insensitive' } },
            { shippingEmail: { contains: 'MAAD-1', mode: 'insensitive' } },
            { shippingPhone: { contains: 'MAAD-1' } },
          ],
        },
      ],
    });
    expect(prisma.order.count).toHaveBeenCalledWith({ where });
  });

  it('applies filters without pagination while keeping the array response', async () => {
    const result = await service.getAllOrders({ status: 'SHIPPED' });

    expect(Array.isArray(result)).toBe(true);
    expect(firstQuery(prisma.order.findMany).where).toEqual({
      status: 'SHIPPED',
    });
  });

  it('returns an empty result set', async () => {
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);

    await expect(service.getAllOrders({ page: '1' })).resolves.toEqual({
      items: [],
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      statusCounts: zeroCounts,
    });
  });

  it('adds store-wide totals per status to a page, ignoring the filters', async () => {
    prisma.order.groupBy.mockResolvedValue([
      { status: 'PENDING', _count: { _all: 4 } },
      { status: 'DELIVERED', _count: { _all: 9 } },
    ]);

    const result = await service.getAllOrders({ page: '1', status: 'SHIPPED' });

    expect(result).toMatchObject({
      statusCounts: { ...zeroCounts, PENDING: 4, DELIVERED: 9 },
    });
    expect(prisma.order.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      _count: { _all: true },
    });
  });

  it('does not compute totals for the original array response', async () => {
    await service.getAllOrders();
    expect(prisma.order.groupBy).not.toHaveBeenCalled();
  });

  it.each([
    ['paid', { payment: { is: { status: 'PAID' } } }],
    ['FAILED', { payment: { is: { status: 'FAILED' } } }],
    [
      'Pending',
      {
        OR: [
          { payment: { is: null } },
          { payment: { is: { status: { notIn: ['PAID', 'FAILED'] } } } },
        ],
      },
    ],
  ])('filters by payment label %s', async (payment, expected) => {
    await service.getAllOrders({ page: '1', payment });

    expect(firstQuery(prisma.order.findMany).where).toEqual(expected);
  });

  it('combines status, payment and search filters', async () => {
    await service.getAllOrders({
      page: '1',
      status: 'pending',
      payment: 'paid',
      search: 'Asha',
    });

    const where = firstQuery(prisma.order.findMany).where as {
      AND: unknown[];
    };
    expect(where.AND).toHaveLength(3);
    expect(where.AND[1]).toEqual({ payment: { is: { status: 'PAID' } } });
  });

  it.each([
    [{ status: 'LOST' }],
    [{ payment: 'refunded' }],
    [{ payment: ['paid', 'failed'] }],
    [{ page: '-2' }],
    [{ limit: '1000' }],
  ])('rejects invalid query %p before querying the database', async (query) => {
    await expect(service.getAllOrders(query)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.order.findMany).not.toHaveBeenCalled();
  });

  it('does not paginate customer order history', async () => {
    await service.getMyOrders(7);

    expect(firstQuery(prisma.order.findMany)).not.toHaveProperty('take');
  });
});
