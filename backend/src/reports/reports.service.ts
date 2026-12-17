import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { RawQueryValue } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { toCsv } from './report-csv';
import { eachDate, parseReportRange, toUtcTimestamp } from './report-range';

/*
 * REPORT CALCULATION RULES (all figures come from PostgreSQL)
 *
 * Range: orders whose createdAt falls on the selected calendar days in
 * Asia/Kolkata (from 00:00 IST to the end of `to`).
 *
 * Counts (reports.view):
 *   totalOrders      every order placed in the range, any status
 *   completedOrders  status DELIVERED
 *   pendingOrders    status PENDING (not yet confirmed)
 *   inProgress       CONFIRMED + PROCESSING + SHIPPED
 *   cancelledOrders  status CANCELLED
 *   codOrders        orders whose payment method is COD
 *   units / product and category performance: order items of NON-cancelled
 *   orders only.
 *
 * Money (finance.view only - removed from the response otherwise):
 *   orderValue        sum of totalAmount of non-cancelled orders (booked value,
 *                     not money received)
 *   completedValue    sum of totalAmount of DELIVERED orders. COD is collected
 *                     on delivery, so this is the realised sales figure.
 *   cancelledValue    sum of totalAmount of CANCELLED orders (never revenue)
 *   averageOrderValue orderValue / number of non-cancelled orders
 *   pendingCodValue   COD payments still PENDING on non-cancelled orders
 *                     (not yet collected)
 *   recordedPayments  sum of Payment rows with status PAID. The application
 *                     never marks a payment PAID without evidence, so for the
 *                     COD launch this is normally 0; it is reported as-is.
 *   Line sales value  quantity x unit price stored on the order item.
 */

const STATUSES = [
  'PENDING',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
] as const;

export const EXPORT_DATASETS = [
  'summary',
  'daily',
  'products',
  'categories',
] as const;
type ExportDataset = (typeof EXPORT_DATASETS)[number];

type DailyRow = {
  day: string;
  placed: bigint | number;
  cancelled: bigint | number;
  order_value: unknown;
  completed_value: unknown;
};
type ProductRow = {
  product_id: number;
  name: string;
  category: string;
  units: bigint | number;
  orders: bigint | number;
  sales_value: unknown;
};
type CategoryRow = {
  category: string;
  units: bigint | number;
  orders: bigint | number;
  sales_value: unknown;
};

const money = (value: unknown) => Math.round(Number(value ?? 0) * 100) / 100;
const count = (value: bigint | number | null | undefined) => Number(value ?? 0);

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(
    query: { range?: RawQueryValue; from?: RawQueryValue; to?: RawQueryValue },
    canViewFinance: boolean,
    now: Date = new Date(),
  ) {
    const range = parseReportRange(query, now);
    const where: Prisma.OrderWhereInput = {
      createdAt: { gte: range.start, lt: range.endExclusive },
    };
    const notCancelled: Prisma.OrderWhereInput = {
      ...where,
      status: { not: 'CANCELLED' },
    };
    const start = toUtcTimestamp(range.start);
    const end = toUtcTimestamp(range.endExclusive);

    const [
      byStatus,
      codOrders,
      daily,
      products,
      categories,
      categoryMeta,
      finance,
    ] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      this.prisma.order.count({
        where: { ...where, payment: { method: 'COD' } },
      }),
      this.prisma.$queryRaw<DailyRow[]>`
          SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
                 COUNT(*) AS placed,
                 COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled,
                 COALESCE(SUM("totalAmount") FILTER (WHERE status <> 'CANCELLED'), 0) AS order_value,
                 COALESCE(SUM("totalAmount") FILTER (WHERE status = 'DELIVERED'), 0) AS completed_value
            FROM "Order"
           WHERE "createdAt" >= ${start}::timestamp(3) AND "createdAt" < ${end}::timestamp(3)
           GROUP BY 1
           ORDER BY 1`,
      this.prisma.$queryRaw<ProductRow[]>`
          SELECT p.id AS product_id, p.name, p.category,
                 SUM(oi.quantity) AS units,
                 COUNT(DISTINCT o.id) AS orders,
                 COALESCE(SUM(oi.quantity * oi.price), 0) AS sales_value
            FROM "OrderItem" oi
            JOIN "Order" o ON o.id = oi."orderId"
            JOIN "Product" p ON p.id = oi."productId"
           WHERE o.status <> 'CANCELLED'
             AND o."createdAt" >= ${start}::timestamp(3) AND o."createdAt" < ${end}::timestamp(3)
           GROUP BY p.id, p.name, p.category
           ORDER BY units DESC, sales_value DESC, p.name ASC
           LIMIT 10`,
      this.prisma.$queryRaw<CategoryRow[]>`
          SELECT p.category,
                 SUM(oi.quantity) AS units,
                 COUNT(DISTINCT o.id) AS orders,
                 COALESCE(SUM(oi.quantity * oi.price), 0) AS sales_value
            FROM "OrderItem" oi
            JOIN "Order" o ON o.id = oi."orderId"
            JOIN "Product" p ON p.id = oi."productId"
           WHERE o.status <> 'CANCELLED'
             AND o."createdAt" >= ${start}::timestamp(3) AND o."createdAt" < ${end}::timestamp(3)
           GROUP BY p.category`,
      this.prisma.category.findMany({
        select: { name: true, displayName: true },
        orderBy: { displayOrder: 'asc' },
      }),
      canViewFinance ? this.financeTotals(where, notCancelled) : null,
    ]);

    const statusCounts = Object.fromEntries(
      STATUSES.map((status) => [
        status,
        byStatus.find((row) => row.status === status)?._count._all ?? 0,
      ]),
    ) as Record<(typeof STATUSES)[number], number>;
    const valueOf = (status: string) =>
      money(byStatus.find((row) => row.status === status)?._sum.totalAmount);
    const totalOrders = Object.values(statusCounts).reduce((a, b) => a + b, 0);
    const nonCancelled = totalOrders - statusCounts.CANCELLED;

    const dailyByDate = new Map(daily.map((row) => [row.day, row]));
    const trend = eachDate(range).map((date) => {
      const row = dailyByDate.get(date);
      return {
        date,
        placed: count(row?.placed),
        cancelled: count(row?.cancelled),
        ...(canViewFinance
          ? {
              orderValue: money(row?.order_value),
              completedValue: money(row?.completed_value),
            }
          : {}),
      };
    });

    const categoryRows = new Map(categories.map((row) => [row.category, row]));
    const knownNames = new Set(categoryMeta.map((c) => c.name));
    const categoryPerformance = [
      ...categoryMeta.map((meta) => ({
        name: meta.name,
        displayName: meta.displayName,
      })),
      // Products whose category is not in the Category table are still counted.
      ...categories
        .filter((row) => !knownNames.has(row.category))
        .map((row) => ({ name: row.category, displayName: row.category })),
    ].map((meta) => {
      const row = categoryRows.get(meta.name);
      return {
        category: meta.name,
        displayName: meta.displayName,
        units: count(row?.units),
        orders: count(row?.orders),
        ...(canViewFinance ? { salesValue: money(row?.sales_value) } : {}),
      };
    });

    return {
      range: {
        preset: range.preset,
        from: range.from,
        to: range.to,
        days: range.days,
        timezone: range.timezone,
      },
      canViewFinance,
      orders: {
        totalOrders,
        completedOrders: statusCounts.DELIVERED,
        pendingOrders: statusCounts.PENDING,
        inProgressOrders:
          statusCounts.CONFIRMED +
          statusCounts.PROCESSING +
          statusCounts.SHIPPED,
        cancelledOrders: statusCounts.CANCELLED,
        codOrders,
        statusCounts,
      },
      finance: finance
        ? {
            orderValue: money(
              STATUSES.filter((s) => s !== 'CANCELLED').reduce(
                (sum, status) => sum + valueOf(status),
                0,
              ),
            ),
            completedValue: valueOf('DELIVERED'),
            cancelledValue: valueOf('CANCELLED'),
            averageOrderValue:
              nonCancelled > 0
                ? money(
                    STATUSES.filter((s) => s !== 'CANCELLED').reduce(
                      (sum, status) => sum + valueOf(status),
                      0,
                    ) / nonCancelled,
                  )
                : 0,
            ...finance,
          }
        : null,
      trend,
      topProducts: products.map((row) => ({
        productId: row.product_id,
        name: row.name,
        category: row.category,
        units: count(row.units),
        orders: count(row.orders),
        ...(canViewFinance ? { salesValue: money(row.sales_value) } : {}),
      })),
      categories: categoryPerformance,
    };
  }

  private async financeTotals(
    where: Prisma.OrderWhereInput,
    notCancelled: Prisma.OrderWhereInput,
  ) {
    const [pendingCod, recorded] = await Promise.all([
      this.prisma.payment.aggregate({
        _sum: { amount: true },
        _count: { _all: true },
        where: { method: 'COD', status: 'PENDING', order: notCancelled },
      }),
      this.prisma.payment.aggregate({
        _sum: { amount: true },
        _count: { _all: true },
        where: { status: 'PAID', order: where },
      }),
    ]);
    return {
      pendingCodValue: money(pendingCod._sum.amount),
      pendingCodOrders: pendingCod._count._all,
      recordedPayments: money(recorded._sum.amount),
      recordedPaymentCount: recorded._count._all,
    };
  }

  /** CSV of one dataset, built from the same permission-filtered overview. */
  async exportCsv(
    query: {
      dataset?: RawQueryValue;
      range?: RawQueryValue;
      from?: RawQueryValue;
      to?: RawQueryValue;
    },
    canViewFinance: boolean,
  ) {
    const dataset = (query.dataset ?? 'summary') as ExportDataset;
    if (!(EXPORT_DATASETS as readonly unknown[]).includes(dataset)) {
      throw new BadRequestException(
        `dataset must be one of: ${EXPORT_DATASETS.join(', ')}.`,
      );
    }
    const report = await this.overview(
      { range: query.range, from: query.from, to: query.to },
      canViewFinance,
    );
    const filename = `maad-report-${dataset}-${report.range.from}-to-${report.range.to}.csv`;
    const f = canViewFinance;
    let csv: string;

    switch (dataset) {
      case 'daily':
        csv = toCsv(
          [
            'Date (IST)',
            'Orders placed',
            'Cancelled',
            ...(f ? ['Order value (INR)', 'Completed value (INR)'] : []),
          ],
          report.trend.map((row) => [
            row.date,
            row.placed,
            row.cancelled,
            ...(f ? [row.orderValue, row.completedValue] : []),
          ]),
        );
        break;
      case 'products':
        csv = toCsv(
          [
            'Product ID',
            'Product',
            'Category',
            'Units sold',
            'Orders',
            ...(f ? ['Sales value (INR)'] : []),
          ],
          report.topProducts.map((row) => [
            row.productId,
            row.name,
            row.category,
            row.units,
            row.orders,
            ...(f ? [row.salesValue] : []),
          ]),
        );
        break;
      case 'categories':
        csv = toCsv(
          [
            'Category',
            'Units sold',
            'Orders',
            ...(f ? ['Sales value (INR)'] : []),
          ],
          report.categories.map((row) => [
            row.displayName,
            row.units,
            row.orders,
            ...(f ? [row.salesValue] : []),
          ]),
        );
        break;
      default: {
        const rows: unknown[][] = [
          [
            'Range',
            `${report.range.from} to ${report.range.to} (${report.range.timezone})`,
          ],
          ['Total orders', report.orders.totalOrders],
          ['Completed (delivered) orders', report.orders.completedOrders],
          ['Pending orders', report.orders.pendingOrders],
          ['In progress orders', report.orders.inProgressOrders],
          ['Cancelled orders', report.orders.cancelledOrders],
          ['COD orders', report.orders.codOrders],
        ];
        if (report.finance) {
          rows.push(
            ['Order value excl. cancelled (INR)', report.finance.orderValue],
            ['Completed order value (INR)', report.finance.completedValue],
            ['Average order value (INR)', report.finance.averageOrderValue],
            ['COD awaiting collection (INR)', report.finance.pendingCodValue],
            ['Recorded paid payments (INR)', report.finance.recordedPayments],
          );
        }
        csv = toCsv(['Metric', 'Value'], rows);
      }
    }
    return { filename, csv };
  }
}
