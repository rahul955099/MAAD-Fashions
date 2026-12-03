import { BadRequestException } from '@nestjs/common';
import {
  AdminOverviewService,
  parseOverviewDays,
} from './admin-overview.service';
import { ALL_PERMISSIONS, ROLE_PERMISSIONS } from '../auth/permissions';

function prismaMock() {
  const count = () => jest.fn().mockResolvedValue(0);
  return {
    order: {
      count: count(),
      groupBy: jest.fn().mockResolvedValue([]),
      findMany: jest.fn().mockResolvedValue([]),
      aggregate: jest.fn().mockResolvedValue({
        _sum: { totalAmount: null },
        _count: { _all: 0 },
      }),
    },
    customOrder: { count: count() },
    contactMessage: { count: count() },
    styleStory: { count: count() },
    user: { count: count(), findMany: jest.fn().mockResolvedValue([]) },
    product: {
      count: count(),
      findMany: jest.fn().mockResolvedValue([]),
      // Prisma field reference used for the per-product low-stock rule.
      fields: { lowStockThreshold: { name: 'lowStockThreshold' } },
    },
    adminActivityLog: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    loginEvent: { count: count() },
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
}

describe('parseOverviewDays', () => {
  it('defaults to 30 days and accepts only supported ranges', () => {
    expect(parseOverviewDays(undefined)).toBe(30);
    expect(parseOverviewDays('90')).toBe(90);
    expect(() => parseOverviewDays('5')).toThrow(BadRequestException);
    expect(() => parseOverviewDays(['7', '30'])).toThrow(BadRequestException);
  });
});

describe('AdminOverviewService', () => {
  it('gives the Super Admin every section', async () => {
    const prisma = prismaMock();
    const service = new AdminOverviewService(prisma as never);
    const result = await service.getOverview([...ALL_PERMISSIONS], 7);

    for (const section of [
      'orders',
      'finance',
      'series',
      'customers',
      'products',
      'team',
      'activity',
    ] as const) {
      expect(result[section]).not.toBeNull();
    }
    expect(result.series).toHaveLength(7);
    expect(result.series?.[0]).toEqual(
      expect.objectContaining({ orders: 0, deliveredValue: 0 }),
    );
  });

  it('never queries data a Product Manager cannot see', async () => {
    const prisma = prismaMock();
    const service = new AdminOverviewService(prisma as never);
    const result = await service.getOverview(
      ROLE_PERMISSIONS.PRODUCT_MANAGER,
      30,
    );

    expect(result.products).not.toBeNull();
    expect(result.orders).toBeNull();
    expect(result.finance).toBeNull();
    expect(result.series).toBeNull();
    expect(result.customers).toBeNull();
    expect(result.team).toBeNull();
    expect(result.activity).toBeNull();
    expect(result.pendingActions).toEqual({
      orders: null,
      customOrders: null,
      messages: null,
      styleStories: null,
    });
    expect(prisma.order.aggregate).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.adminActivityLog.findMany).not.toHaveBeenCalled();
  });

  it('shows order counts but no revenue to an Order Manager', async () => {
    const prisma = prismaMock();
    const service = new AdminOverviewService(prisma as never);
    const result = await service.getOverview(ROLE_PERMISSIONS.ORDER_MANAGER, 7);

    expect(result.orders).not.toBeNull();
    expect(result.finance).toBeNull();
    expect(result.series?.[0]).not.toHaveProperty('deliveredValue');
    expect(result.series?.[0]).toHaveProperty('orders');
    expect(prisma.order.aggregate).not.toHaveBeenCalled();
  });

  it('shows revenue but not customer records to a Reports Manager', async () => {
    const prisma = prismaMock();
    const service = new AdminOverviewService(prisma as never);
    const result = await service.getOverview(
      ROLE_PERMISSIONS.REPORTS_MANAGER,
      30,
    );

    expect(result.finance).not.toBeNull();
    expect(result.customers).toBeNull();
    expect(result.orders).toBeNull();
    expect(result.series?.[0]).not.toHaveProperty('orders');
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});
