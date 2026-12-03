import { BadRequestException, Injectable } from '@nestjs/common';
import type { RawQueryValue } from '../common/pagination';
import { PERMISSIONS, STAFF_ROLES } from '../auth/permissions';
import { UserRole } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

export const OVERVIEW_RANGES = [7, 30, 90, 365] as const;
const RECENT_LIMIT = 6;

type SeriesRow = {
  day: Date;
  orders: bigint | number;
  delivered_value: unknown;
};

export function parseOverviewDays(value: RawQueryValue): number {
  if (value === undefined || value === '') {
    return 30;
  }
  const days = typeof value === 'string' ? Number(value) : NaN;
  if (!(OVERVIEW_RANGES as readonly number[]).includes(days)) {
    throw new BadRequestException(
      `days must be one of ${OVERVIEW_RANGES.join(', ')}.`,
    );
  }
  return days;
}

/**
 * Permission-scoped dashboard data. Every section is read from PostgreSQL and
 * included only when the caller holds the permission that protects the same
 * information elsewhere in the API (orders, customers, finance, ...).
 */
@Injectable()
export class AdminOverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(permissions: readonly string[], days: number) {
    const can = (permission: string) => permissions.includes(permission);
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - (days - 1));

    const seeOrders = can(PERMISSIONS.ORDERS_VIEW);
    const seeFinance = can(PERMISSIONS.FINANCE_VIEW);
    const seeProducts =
      can(PERMISSIONS.PRODUCTS_MANAGE) || can(PERMISSIONS.INVENTORY_MANAGE);

    const [
      orders,
      finance,
      series,
      customers,
      products,
      team,
      activity,
      pending,
    ] = await Promise.all([
      seeOrders ? this.orders(since) : null,
      seeFinance ? this.finance(since) : null,
      seeOrders || seeFinance ? this.series(since) : null,
      can(PERMISSIONS.CUSTOMERS_VIEW) ? this.customers(since) : null,
      seeProducts ? this.products() : null,
      can(PERMISSIONS.TEAM_MANAGE) ? this.team() : null,
      can(PERMISSIONS.AUDIT_VIEW) ? this.activity(since) : null,
      this.pendingActions(can),
    ]);

    return {
      range: { days, from: since.toISOString(), to: new Date().toISOString() },
      stockRule:
        'Out of stock: 0. Low stock: 1 up to the product threshold (default 5).',
      orders,
      finance,
      series: series
        ? series.map((point) => ({
            date: point.date,
            ...(seeOrders ? { orders: point.orders } : {}),
            ...(seeFinance ? { deliveredValue: point.deliveredValue } : {}),
          }))
        : null,
      customers,
      products,
      team,
      activity,
      pendingActions: pending,
    };
  }

  private async orders(since: Date) {
    const [total, inRange, byStatus, recent] = await Promise.all([
      this.prisma.order.count(),
      this.prisma.order.count({ where: { createdAt: { gte: since } } }),
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.order.findMany({
        select: {
          id: true,
          orderNumber: true,
          shippingName: true,
          status: true,
          totalAmount: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: RECENT_LIMIT,
      }),
    ]);

    const statusCounts: Record<string, number> = {
      PENDING: 0,
      CONFIRMED: 0,
      PROCESSING: 0,
      SHIPPED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
    };
    for (const row of byStatus) {
      statusCounts[String(row.status)] = row._count._all;
    }

    return {
      total,
      inRange,
      statusCounts,
      recent: recent.map((order) => ({
        ...order,
        totalAmount: Number(order.totalAmount),
      })),
    };
  }

  private async finance(since: Date) {
    const [allTime, inRange] = await Promise.all([
      this.prisma.order.aggregate({
        _sum: { totalAmount: true },
        where: { status: 'DELIVERED' },
      }),
      this.prisma.order.aggregate({
        _sum: { totalAmount: true },
        _count: { _all: true },
        where: { status: 'DELIVERED', createdAt: { gte: since } },
      }),
    ]);
    return {
      // Revenue = value of delivered orders (COD is collected on delivery).
      deliveredRevenue: Number(allTime._sum.totalAmount ?? 0),
      deliveredRevenueInRange: Number(inRange._sum.totalAmount ?? 0),
      deliveredOrdersInRange: inRange._count._all,
    };
  }

  private async series(since: Date) {
    const rows = await this.prisma.$queryRaw<SeriesRow[]>`
      SELECT date_trunc('day', "createdAt") AS day,
             COUNT(*) FILTER (WHERE status <> 'CANCELLED') AS orders,
             COALESCE(SUM("totalAmount") FILTER (WHERE status = 'DELIVERED'), 0)
               AS delivered_value
        FROM "Order"
       WHERE "createdAt" >= ${since}
       GROUP BY 1
       ORDER BY 1`;

    const byDay = new Map(
      rows.map((row) => [
        new Date(row.day).toISOString().slice(0, 10),
        {
          orders: Number(row.orders),
          deliveredValue: Number(row.delivered_value ?? 0),
        },
      ]),
    );

    // One point per day, including days without orders.
    const points: { date: string; orders: number; deliveredValue: number }[] =
      [];
    const cursor = new Date(since);
    const today = new Date().toISOString().slice(0, 10);
    for (;;) {
      const date = cursor.toISOString().slice(0, 10);
      points.push({
        date,
        ...(byDay.get(date) ?? { orders: 0, deliveredValue: 0 }),
      });
      if (date >= today) break;
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return points;
  }

  private async customers(since: Date) {
    const [total, newInRange, recent] = await Promise.all([
      this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
      this.prisma.user.count({
        where: { role: 'CUSTOMER', createdAt: { gte: since } },
      }),
      this.prisma.user.findMany({
        where: { role: 'CUSTOMER' },
        select: { id: true, name: true, email: true, createdAt: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: RECENT_LIMIT,
      }),
    ]);
    return { total, newInRange, recent };
  }

  // Same rule as the inventory module (src/inventory/stock-rules.ts):
  // out of stock = 0; low stock = 1..product.lowStockThreshold.
  private async products() {
    const threshold = this.prisma.product.fields.lowStockThreshold;
    const needsRestock = {
      isActive: true,
      stock: { lte: threshold },
    };
    const [active, total, lowStockCount, outOfStockCount, lowStock] =
      await Promise.all([
        this.prisma.product.count({ where: { isActive: true } }),
        this.prisma.product.count(),
        this.prisma.product.count({
          where: {
            isActive: true,
            AND: [{ stock: { gt: 0 } }, { stock: { lte: threshold } }],
          },
        }),
        this.prisma.product.count({
          where: { isActive: true, stock: { lte: 0 } },
        }),
        this.prisma.product.findMany({
          where: needsRestock,
          select: {
            id: true,
            name: true,
            category: true,
            stock: true,
            lowStockThreshold: true,
          },
          orderBy: [{ stock: 'asc' }, { name: 'asc' }],
          take: 8,
        }),
      ]);
    return { active, total, lowStockCount, outOfStockCount, lowStock };
  }

  private async team() {
    const staff = { role: { in: [...STAFF_ROLES] as UserRole[] } };
    const [active, suspended, pendingInvites] = await Promise.all([
      this.prisma.user.count({ where: { ...staff, isActive: true } }),
      this.prisma.user.count({ where: { ...staff, isActive: false } }),
      this.prisma.user.count({
        where: { ...staff, resetPasswordExpires: { gt: new Date() } },
      }),
    ]);
    return { active, suspended, pendingInvites };
  }

  private async activity(since: Date) {
    const [recent, byAction, failedLogins, successfulLogins] =
      await Promise.all([
        this.prisma.adminActivityLog.findMany({
          select: {
            id: true,
            action: true,
            targetType: true,
            targetId: true,
            createdAt: true,
            actor: { select: { id: true, name: true, email: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 8,
        }),
        this.prisma.adminActivityLog.groupBy({
          by: ['action'],
          where: { createdAt: { gte: since } },
          _count: { _all: true },
        }),
        this.prisma.loginEvent.count({
          where: { success: false, createdAt: { gte: since } },
        }),
        this.prisma.loginEvent.count({
          where: { success: true, createdAt: { gte: since } },
        }),
      ]);
    return {
      recent,
      summary: byAction
        .map((row) => ({ action: row.action, count: row._count._all }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
      failedLogins,
      successfulLogins,
    };
  }

  private async pendingActions(can: (permission: string) => boolean) {
    const [orders, customOrders, messages, styleStories] = await Promise.all([
      can(PERMISSIONS.ORDERS_VIEW)
        ? this.prisma.order.count({ where: { status: 'PENDING' } })
        : null,
      can(PERMISSIONS.ORDERS_VIEW)
        ? this.prisma.customOrder.count({ where: { status: 'PENDING' } })
        : null,
      can(PERMISSIONS.SUPPORT_MANAGE)
        ? this.prisma.contactMessage.count({ where: { status: 'NEW' } })
        : null,
      can(PERMISSIONS.CONTENT_MANAGE)
        ? this.prisma.styleStory.count({ where: { status: 'PENDING' } })
        : null,
    ]);
    return { orders, customOrders, messages, styleStories };
  }
}
