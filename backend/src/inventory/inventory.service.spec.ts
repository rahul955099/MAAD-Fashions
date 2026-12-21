import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { planAdjustment, stockStatus } from './stock-rules';

/** expect.objectContaining with a typed result (keeps lint type-safe). */
const partial = <T extends object>(value: T): T =>
  expect.objectContaining(value) as T;

describe('stock rules', () => {
  it('classifies stock against the product threshold', () => {
    expect(stockStatus(0, 5)).toBe('out_of_stock');
    expect(stockStatus(1, 5)).toBe('low_stock');
    expect(stockStatus(5, 5)).toBe('low_stock');
    expect(stockStatus(6, 5)).toBe('in_stock');
    expect(stockStatus(1, 0)).toBe('in_stock');
  });

  it('adds, removes and corrects stock', () => {
    expect(planAdjustment(4, { type: 'STOCK_IN', quantity: 6 })).toEqual({
      previousStock: 4,
      resultingStock: 10,
      quantityChange: 6,
    });
    expect(planAdjustment(4, { type: 'STOCK_OUT', quantity: 4 })).toEqual({
      previousStock: 4,
      resultingStock: 0,
      quantityChange: -4,
    });
    expect(planAdjustment(4, { type: 'ADJUSTMENT', quantity: 1 })).toEqual({
      previousStock: 4,
      resultingStock: 1,
      quantityChange: -3,
    });
  });

  it('never allows negative stock or empty movements', () => {
    expect(() => planAdjustment(3, { type: 'STOCK_OUT', quantity: 4 })).toThrow(
      'only 3 in stock',
    );
    expect(() => planAdjustment(3, { type: 'STOCK_IN', quantity: 0 })).toThrow(
      BadRequestException,
    );
    expect(() => planAdjustment(3, { type: 'STOCK_OUT', quantity: 0 })).toThrow(
      BadRequestException,
    );
    expect(() =>
      planAdjustment(3, { type: 'ADJUSTMENT', quantity: 3 }),
    ).toThrow('same as the current stock');
    expect(() =>
      planAdjustment(3, { type: 'ADJUSTMENT', quantity: -1 }),
    ).toThrow(BadRequestException);
    expect(() =>
      planAdjustment(2_147_483_000, { type: 'STOCK_IN', quantity: 1_000_000 }),
    ).toThrow('too large');
  });

  it('rejects a change when stock moved since the admin looked (concurrency)', () => {
    expect(() =>
      planAdjustment(7, { type: 'STOCK_IN', quantity: 1, expectedStock: 9 }),
    ).toThrow(ConflictException);
    expect(
      planAdjustment(9, { type: 'STOCK_IN', quantity: 1, expectedStock: 9 })
        .resultingStock,
    ).toBe(10);
  });
});

function txMock(locked: { id: number; name: string; stock: number }[]) {
  return {
    $queryRaw: jest.fn().mockResolvedValue(locked),
    product: { update: jest.fn().mockResolvedValue({}) },
    stockMovement: {
      create: jest.fn(({ data }: { data: object }) =>
        Promise.resolve({ id: 55, ...data }),
      ),
    },
    adminActivityLog: { create: jest.fn().mockResolvedValue({}) },
  };
}

describe('InventoryService.adjust', () => {
  function serviceWith(tx: ReturnType<typeof txMock>) {
    const prisma = {
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) =>
        Promise.resolve(fn(tx)),
      ),
    };
    return new InventoryService(prisma as never);
  }

  it('locks the row, updates stock, records history and audit in one transaction', async () => {
    const tx = txMock([{ id: 4, name: 'Silk Saree', stock: 3 }]);
    const result = await serviceWith(tx).adjust(
      12,
      '4',
      { type: 'STOCK_IN', quantity: 5, reason: '  New delivery  ' },
      '203.0.113.4',
    );

    expect(result.stock).toBe(8);
    const lockSql = (tx.$queryRaw.mock.calls[0] as [string[]])[0].join('?');
    expect(lockSql).toContain('FOR UPDATE');
    expect(tx.product.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { stock: 8 },
    });
    expect(tx.stockMovement.create).toHaveBeenCalledWith({
      data: {
        productId: 4,
        type: 'STOCK_IN',
        quantityChange: 5,
        previousStock: 3,
        resultingStock: 8,
        reason: 'New delivery',
        actorId: 12,
      },
    });
    expect(tx.adminActivityLog.create).toHaveBeenCalledWith({
      data: partial({
        actorId: 12,
        action: 'INVENTORY_STOCK_IN',
        targetType: 'Product',
        targetId: '4',
        ipAddress: '203.0.113.4',
        details: partial({
          previousStock: 3,
          resultingStock: 8,
        }),
      }),
    });
  });

  it('writes nothing when the reduction would make stock negative', async () => {
    const tx = txMock([{ id: 4, name: 'Silk Saree', stock: 2 }]);
    await expect(
      serviceWith(tx).adjust(12, 4, {
        type: 'STOCK_OUT',
        quantity: 3,
        reason: 'Damaged',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.product.update).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
    expect(tx.adminActivityLog.create).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown product and 400 for a bad id', async () => {
    const tx = txMock([]);
    await expect(
      serviceWith(tx).adjust(12, 999, {
        type: 'STOCK_IN',
        quantity: 1,
        reason: 'abc',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      serviceWith(tx).adjust(12, 'abc', {
        type: 'STOCK_IN',
        quantity: 1,
        reason: 'abc',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('InventoryService.list', () => {
  it('validates filters and builds the per-product low-stock condition', async () => {
    const prisma = {
      category: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { name: 'Sarees', displayName: 'Sarees', teluguName: 'చీరలు' },
          ]),
      },
      product: {
        fields: { lowStockThreshold: 'THRESHOLD_REF' },
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1,
            name: 'Kanchi',
            category: 'Sarees',
            subCategory: null,
            stock: 2,
            lowStockThreshold: 5,
            isActive: true,
            updatedAt: new Date(),
            images: [],
            stockMovements: [],
          },
        ]),
      },
    };
    const service = new InventoryService(prisma as never);
    const page = await service.list({
      status: 'low_stock',
      category: 'Sarees',
    });

    expect(page.items[0]).toMatchObject({
      status: 'low_stock',
      categoryTeluguName: 'చీరలు',
    });
    const [countArgs] = prisma.product.count.mock.calls[0] as [
      { where: unknown },
    ];
    const where = countArgs.where;
    expect(JSON.stringify(where)).toContain('THRESHOLD_REF');

    await expect(service.list({ status: 'nearly' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.list({ category: 'Shoes' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.list({ sort: 'price' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
