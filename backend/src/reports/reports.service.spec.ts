import { BadRequestException } from '@nestjs/common';
import { csvCell, toCsv } from './report-csv';
import { eachDate, istDate, parseReportRange } from './report-range';
import { ReportsService } from './reports.service';

describe('report date ranges (Asia/Kolkata)', () => {
  // 2026-03-10 19:00 UTC = 2026-03-11 00:30 IST: already "tomorrow" in India.
  const justAfterIstMidnight = new Date('2026-03-10T19:00:00.000Z');

  it('uses the Indian calendar date, not the UTC date', () => {
    expect(istDate(justAfterIstMidnight)).toBe('2026-03-11');
    expect(istDate(new Date('2026-03-10T18:29:59.999Z'))).toBe('2026-03-10');
    expect(istDate(new Date('2026-03-10T18:30:00.000Z'))).toBe('2026-03-11');
  });

  it('builds presets ending today (IST) with exact UTC bounds', () => {
    const today = parseReportRange({ range: 'today' }, justAfterIstMidnight);
    expect(today).toMatchObject({
      from: '2026-03-11',
      to: '2026-03-11',
      days: 1,
    });
    expect(today.start.toISOString()).toBe('2026-03-10T18:30:00.000Z');
    expect(today.endExclusive.toISOString()).toBe('2026-03-11T18:30:00.000Z');

    const week = parseReportRange({ range: '7d' }, justAfterIstMidnight);
    expect(week).toMatchObject({
      from: '2026-03-05',
      to: '2026-03-11',
      days: 7,
    });
    expect(parseReportRange({}, justAfterIstMidnight).days).toBe(30);
    expect(eachDate(week)).toHaveLength(7);
  });

  it('validates custom ranges', () => {
    const now = justAfterIstMidnight;
    expect(
      parseReportRange(
        { range: 'custom', from: '2026-02-01', to: '2026-02-28' },
        now,
      ).days,
    ).toBe(28);
    const bad = [
      { range: 'custom', from: '2026-02-30', to: '2026-03-01' },
      { range: 'custom', from: '2026-03-05', to: '2026-03-01' },
      { range: 'custom', from: '2026-03-01', to: '2026-03-12' }, // future in IST
      { range: 'custom', from: '2019-12-31', to: '2020-01-02' },
      { range: 'custom', from: '2024-01-01', to: '2025-12-31' }, // > 366 days
      { range: 'custom', from: '2026-03-01' },
      { range: 'week' },
      { range: '7d', from: '2026-03-01' },
      { range: ['7d', '30d'] },
    ];
    for (const query of bad) {
      expect(() => parseReportRange(query as never, now)).toThrow(
        BadRequestException,
      );
    }
  });
});

describe('report CSV', () => {
  it('escapes quotes, commas and newlines and blocks formula injection', () => {
    expect(csvCell('Silk, "Kanchi"')).toBe('"Silk, ""Kanchi"""');
    expect(csvCell('=HYPERLINK("http://x")')).toBe(
      '"\'=HYPERLINK(""http://x"")"',
    );
    expect(csvCell('+91 98765')).toBe("'+91 98765");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell(-25.5)).toBe('-25.5');
    expect(csvCell(null)).toBe('');
    expect(toCsv(['A', 'B'], [[1, 'x\ny']])).toBe('A,B\r\n1,"x\ny"');
  });
});

function prismaMock() {
  return {
    order: {
      groupBy: jest.fn().mockResolvedValue([
        { status: 'PENDING', _count: { _all: 2 }, _sum: { totalAmount: 1000 } },
        {
          status: 'DELIVERED',
          _count: { _all: 1 },
          _sum: { totalAmount: 1500.5 },
        },
        {
          status: 'CANCELLED',
          _count: { _all: 1 },
          _sum: { totalAmount: 700 },
        },
      ]),
      count: jest.fn().mockResolvedValue(4),
    },
    $queryRaw: jest
      .fn()
      // daily
      .mockResolvedValueOnce([
        {
          day: '2026-03-11',
          placed: 4n,
          cancelled: 1n,
          order_value: '2500.50',
          completed_value: '1500.50',
        },
      ])
      // products
      .mockResolvedValueOnce([
        {
          product_id: 3,
          name: 'Kanchi',
          category: 'Sarees',
          units: 3n,
          orders: 2n,
          sales_value: '2500.50',
        },
      ])
      // categories
      .mockResolvedValueOnce([
        { category: 'Sarees', units: 3n, orders: 2n, sales_value: '2500.50' },
      ]),
    category: {
      findMany: jest.fn().mockResolvedValue([
        { name: 'Dresses', displayName: 'Dresses' },
        { name: 'Sarees', displayName: 'Sarees' },
      ]),
    },
    payment: {
      aggregate: jest
        .fn()
        .mockResolvedValueOnce({ _sum: { amount: 1000 }, _count: { _all: 2 } })
        .mockResolvedValueOnce({ _sum: { amount: null }, _count: { _all: 0 } }),
    },
  };
}

describe('ReportsService', () => {
  const now = new Date('2026-03-11T06:00:00.000Z');

  it('computes order counts and money totals by the documented rules', async () => {
    const prisma = prismaMock();
    const report = await new ReportsService(prisma as never).overview(
      { range: 'today' },
      true,
      now,
    );
    expect(report.orders).toMatchObject({
      totalOrders: 4,
      completedOrders: 1,
      pendingOrders: 2,
      cancelledOrders: 1,
      codOrders: 4,
    });
    expect(report.finance).toEqual({
      orderValue: 2500.5, // PENDING + DELIVERED, cancelled excluded
      completedValue: 1500.5,
      cancelledValue: 700,
      averageOrderValue: 833.5, // 2500.50 / 3 non-cancelled orders
      pendingCodValue: 1000,
      pendingCodOrders: 2,
      recordedPayments: 0,
      recordedPaymentCount: 0,
    });
    expect(report.trend).toEqual([
      {
        date: '2026-03-11',
        placed: 4,
        cancelled: 1,
        orderValue: 2500.5,
        completedValue: 1500.5,
      },
    ]);
    expect(report.categories).toEqual([
      {
        category: 'Dresses',
        displayName: 'Dresses',
        units: 0,
        orders: 0,
        salesValue: 0,
      },
      {
        category: 'Sarees',
        displayName: 'Sarees',
        units: 3,
        orders: 2,
        salesValue: 2500.5,
      },
    ]);
  });

  it('never computes or returns money values without finance.view', async () => {
    const prisma = prismaMock();
    const report = await new ReportsService(prisma as never).overview(
      { range: 'today' },
      false,
      now,
    );
    expect(report.finance).toBeNull();
    expect(prisma.payment.aggregate).not.toHaveBeenCalled();
    const json = JSON.stringify(report);
    for (const key of [
      'orderValue',
      'completedValue',
      'salesValue',
      'recordedPayments',
    ]) {
      expect(json).not.toContain(key);
    }
    expect(report.orders.totalOrders).toBe(4);
  });

  it('exports CSV without finance columns for non-finance users', async () => {
    const service = new ReportsService(prismaMock() as never);
    const { csv, filename } = await service.exportCsv(
      { dataset: 'products', range: '7d' },
      false,
    );
    expect(filename).toMatch(/^maad-report-products-\d{4}-\d{2}-\d{2}-to-/);
    expect(csv.split('\r\n')[0]).toBe(
      'Product ID,Product,Category,Units sold,Orders',
    );
    await expect(
      service.exportCsv({ dataset: 'customers' }, true),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
