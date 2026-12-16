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

  it('shows every operational section to an ADMIN, but not the team or audit activity', async () => {
    const prisma = prismaMock();
    const service = new AdminOverviewService(prisma as never);
    const result = await service.getOverview(ROLE_PERMISSIONS.ADMIN, 30);

    for (const section of [
      'products',
      'orders',
      'finance',
      'series',
      'customers',
    ] as const) {
      expect(result[section]).not.toBeNull();
    }
    expect(result.series?.[0]).toHaveProperty('orders');
    expect(result.series?.[0]).toHaveProperty('deliveredValue');
    expect(result.team).toBeNull();
    expect(result.activity).toBeNull();
    expect(prisma.adminActivityLog.findMany).not.toHaveBeenCalled();
  });

  it('shows nothing to a caller without permissions', async () => {
    const prisma = prismaMock();
    const service = new AdminOverviewService(prisma as never);
    const result = await service.getOverview([], 30);
    for (const section of [
      'products',
      'orders',
      'finance',
      'series',
      'customers',
      'team',
      'activity',
    ] as const) {
      expect(result[section]).toBeNull();
    }
    expect(prisma.order.aggregate).not.toHaveBeenCalled();
  });
});
