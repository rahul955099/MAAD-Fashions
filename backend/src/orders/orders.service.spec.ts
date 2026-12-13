import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { PaymentStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { OrdersService } from './orders.service';

type TestProduct = {
  id: number;
  name: string;
  price: number;
  salePrice?: number | null;
  stock: number;
  isActive: boolean;
  sizes?: string[];
};

type TestOrder = {
  id: number;
  orderNumber: string;
  status: string;
  items: Array<{ productId: number; quantity: number }>;
};

type OrderCreateInput = {
  orderNumber: string;
  userId: number;
  status: string;
  totalAmount: string;
  items: {
    create: Array<{
      productId: number;
      quantity: number;
      price: number;
    }>;
  };
  payment: {
    create: {
      amount: string;
      method: string;
      status: string;
    };
  };
};

type TestMovement = {
  productId: number;
  type: string;
  quantityChange: number;
  previousStock: number;
  resultingStock: number;
  reason: string;
  orderId: number;
};

type TestSettings = {
  acceptingOrders: boolean;
  ordersPausedMessage: string | null;
} | null;

type TransactionMock = {
  category: { findMany: jest.Mock };
  product: {
    findMany: jest.Mock;
    updateMany: jest.Mock;
    findUnique: jest.Mock;
  };
  storeSettings: { findUnique: jest.Mock };
  stockMovement: { create: jest.Mock; createMany: jest.Mock };
  order: {
    create: jest.Mock;
    findUnique: jest.Mock;
    updateMany: jest.Mock;
  };
};

type TransactionCallback = (transaction: TransactionMock) => Promise<unknown>;

/** The arguments of the first order.create call, typed. */
function orderCreateArgs(transaction: TransactionMock): {
  data: OrderCreateInput;
} {
  const calls = transaction.order.create.mock.calls as Array<
    [{ data: OrderCreateInput }]
  >;
  return calls[0][0];
}

function createTransactionMock(
  products: TestProduct[],
  orders: TestOrder[],
  movements: TestMovement[] = [],
  settings: TestSettings = null,
): TransactionMock {
  let nextOrderId = 100;

  return {
    // No hidden categories in these unit tests (covered by the DB tests).
    category: { findMany: jest.fn(() => Promise.resolve([])) },
    storeSettings: { findUnique: jest.fn(() => Promise.resolve(settings)) },
    stockMovement: {
      create: jest.fn((args: { data: TestMovement }) => {
        movements.push(args.data);
        return Promise.resolve(args.data);
      }),
      createMany: jest.fn((args: { data: TestMovement[] }) => {
        movements.push(...args.data);
        return Promise.resolve({ count: args.data.length });
      }),
    },
    product: {
      findUnique: jest.fn((args: { where: { id: number } }) => {
        const product = products.find((p) => p.id === args.where.id);
        return Promise.resolve(product ? { stock: product.stock } : null);
      }),
      findMany: jest.fn(
        async (args: {
          where: {
            AND: Array<{ id?: { in: number[] }; isActive?: boolean }>;
          };
        }) => {
          const ids = args.where.AND.find((c) => c.id)?.id?.in ?? [];
          const active = args.where.AND.find(
            (c) => c.isActive !== undefined,
          )?.isActive;
          return products.filter(
            (product) =>
              ids.includes(product.id) && product.isActive === active,
          );
        },
      ),
      updateMany: jest.fn(
        async (args: {
          where: {
            id: number;
            isActive?: boolean;
            stock?: { gte?: number; lte?: number };
          };
          data: { stock: { decrement?: number; increment?: number } };
        }) => {
          const product = products.find(
            (candidate) =>
              candidate.id === args.where.id &&
              (args.where.isActive === undefined ||
                candidate.isActive === args.where.isActive) &&
              (args.where.stock?.gte === undefined ||
                candidate.stock >= args.where.stock.gte) &&
              (args.where.stock?.lte === undefined ||
                candidate.stock <= args.where.stock.lte),
          );
          if (!product) {
            return { count: 0 };
          }

          if (args.data.stock.decrement !== undefined) {
            product.stock -= args.data.stock.decrement;
          }
          if (args.data.stock.increment !== undefined) {
            product.stock += args.data.stock.increment;
          }

          return { count: 1 };
        },
      ),
    },
    order: {
      create: jest.fn(async (args: { data: OrderCreateInput }) => {
        const order: TestOrder = {
          id: nextOrderId++,
          orderNumber: args.data.orderNumber,
          status: args.data.status,
          items: args.data.items.create.map(({ productId, quantity }) => ({
            productId,
            quantity,
          })),
        };
        orders.push(order);
        return order;
      }),
      findUnique: jest.fn(
        async (args: { where: { id: number } }) =>
          orders.find((order) => order.id === args.where.id) ?? null,
      ),
      updateMany: jest.fn(
        async (args: {
          where: { id: number; status: string };
          data: { status: string };
        }) => {
          const order = orders.find(
            (candidate) =>
              candidate.id === args.where.id &&
              candidate.status === args.where.status,
          );
          if (!order) {
            return { count: 0 };
          }

          order.status = args.data.status;
          return { count: 1 };
        },
      ),
    },
  };
}

describe('OrdersService', () => {
  let service: OrdersService;
  let inventory: TestProduct[];
  let storedOrders: TestOrder[];
  let transactions: TransactionMock[];
  let movements: TestMovement[];
  let settings: TestSettings;

  const prisma = {
    $transaction: jest.fn(),
    order: {
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    inventory = [
      {
        id: 8,
        name: 'Silk Dress',
        price: 19.99,
        stock: 10,
        isActive: true,
      },
      {
        id: 9,
        name: 'Party Dress',
        price: 29.5,
        stock: 5,
        isActive: true,
      },
    ];
    storedOrders = [];
    transactions = [];
    movements = [];
    settings = null;
    prisma.order.findMany.mockReset().mockResolvedValue([]);
    prisma.$transaction.mockReset();
    prisma.$transaction.mockImplementation(
      async (callback: TransactionCallback) => {
        const workingInventory = inventory.map((product) => ({ ...product }));
        const workingOrders = storedOrders.map((order) => ({
          ...order,
          items: order.items.map((item) => ({ ...item })),
        }));
        const workingMovements: TestMovement[] = [];
        const transaction = createTransactionMock(
          workingInventory,
          workingOrders,
          workingMovements,
          settings,
        );
        transactions.push(transaction);

        const result = await callback(transaction);
        // Committed only when the callback succeeds (rollback otherwise).
        inventory = workingInventory;
        storedOrders = workingOrders;
        movements.push(...workingMovements);
        return result;
      },
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        MailService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  function orderPayload(
    items: Array<{ id: number; quantity: number; size?: string }>,
  ) {
    return {
      customer: {
        name: 'Customer',
        email: 'customer@example.com',
        phone: '1234567890',
        address: '1 Main Street',
        city: 'City',
        state: 'State',
        pincode: '12345',
      },
      items,
      paymentMethod: 'COD',
    } as const;
  }

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('creates a COD order at database prices and deducts stock transactionally', async () => {
    const result = await service.createOrder(
      4,
      orderPayload([{ id: 8, quantity: 2 }]),
    );

    expect(result.orderNumber).toMatch(/^MAAD-/);
    expect(inventory.find((product) => product.id === 8)?.stock).toBe(8);
    expect(transactions[0].product.updateMany).toHaveBeenCalledWith({
      where: {
        id: 8,
        isActive: true,
        stock: { gte: 2 },
      },
      data: {
        stock: { decrement: 2 },
      },
    });

    const orderCreate = orderCreateArgs(transactions[0]);
    expect(orderCreate.data.userId).toBe(4);
    expect(orderCreate.data.status).toBe('PENDING');
    expect(orderCreate.data.totalAmount).toBe('39.98');
    expect(orderCreate.data.items.create).toEqual([
      { productId: 8, quantity: 2, price: 19.99, size: null },
    ]);
    expect(orderCreate.data.payment.create).toEqual({
      amount: '39.98',
      method: 'COD',
      status: PaymentStatus.PENDING,
    });
  });

  it('charges the discount price when a product has one', async () => {
    inventory[0].salePrice = 14.5;

    await service.createOrder(4, orderPayload([{ id: 8, quantity: 2 }]));

    const orderCreate = orderCreateArgs(transactions[0]);
    expect(orderCreate.data.totalAmount).toBe('29.00');
    expect(orderCreate.data.items.create).toEqual([
      { productId: 8, quantity: 2, price: 14.5, size: null },
    ]);
  });

  it('stores the selected size on each order item', async () => {
    inventory[0].sizes = ['M', 'XL'];
    await service.createOrder(
      4,
      orderPayload([
        { id: 8, quantity: 1, size: ' xl ' },
        { id: 8, quantity: 1, size: 'M' },
      ]),
    );

    const [[createArgs]] = transactions[0].order.create.mock.calls as Array<
      [{ data: { items: { create: Array<{ size: string | null }> } } }]
    >;
    expect(createArgs.data.items.create.map((item) => item.size)).toEqual([
      'XL',
      'M',
    ]);
    // Two sizes of the same product share one stock deduction of 2.
    expect(transactions[0].product.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { stock: { decrement: 2 } },
      }),
    );
  });

  it.each([
    [
      'a size the product is not offered in',
      'XXL',
      'Size XXL is not available',
    ],
    ['no size for a product that has sizes', undefined, 'Choose a size'],
  ])(
    'rejects %s, without creating an order or changing stock',
    async (_, size, message) => {
      inventory[0].sizes = ['M', 'XL'];
      await expect(
        service.createOrder(4, orderPayload([{ id: 8, quantity: 1, size }])),
      ).rejects.toThrow(message);

      expect(storedOrders).toHaveLength(0);
      expect(inventory[0].stock).toBe(10);
      expect(movements).toHaveLength(0);
    },
  );

  it('ignores a size sent for a product that has no sizes', async () => {
    inventory[1].sizes = [];
    await service.createOrder(
      4,
      orderPayload([{ id: 9, quantity: 1, size: 'M' }]),
    );

    const [[createArgs]] = transactions[0].order.create.mock.calls as Array<
      [{ data: { items: { create: Array<{ size: string | null }> } } }]
    >;
    expect(createArgs.data.items.create[0].size).toBeNull();
  });

  it('never lets stock go below zero, also across several sizes', async () => {
    inventory[0].sizes = ['M', 'XL'];
    await expect(
      service.createOrder(
        4,
        orderPayload([
          { id: 8, quantity: 6, size: 'M' },
          { id: 8, quantity: 5, size: 'XL' },
        ]),
      ),
    ).rejects.toThrow('do not have sufficient stock');

    expect(inventory[0].stock).toBe(10);
    expect(storedOrders).toHaveLength(0);
  });

  it('rejects duplicate item quantities above the per-product limit', async () => {
    await expect(
      service.createOrder(
        4,
        orderPayload([
          { id: 8, quantity: 60 },
          { id: 8, quantity: 40 },
        ]),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects invalid quantities before starting a transaction', async () => {
    await expect(
      service.createOrder(4, orderPayload([{ id: 8, quantity: 0 }])),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects totals outside the database decimal range', async () => {
    inventory[0].price = 99_999_999.99;

    await expect(
      service.createOrder(4, orderPayload([{ id: 8, quantity: 2 }])),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(inventory[0].stock).toBe(10);
    expect(transactions[0].product.updateMany).not.toHaveBeenCalled();
  });

  it('rolls back earlier stock deductions when a later item is unavailable', async () => {
    inventory[1].stock = 0;

    await expect(
      service.createOrder(
        4,
        orderPayload([
          { id: 8, quantity: 2 },
          { id: 9, quantity: 1 },
        ]),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(inventory.map((product) => product.stock)).toEqual([10, 0]);
    expect(transactions[0].product.updateMany).toHaveBeenCalledTimes(2);
    expect(transactions[0].order.create).not.toHaveBeenCalled();
  });

  it('rejects inactive or missing products without creating an order', async () => {
    inventory[0].isActive = false;

    await expect(
      service.createOrder(4, orderPayload([{ id: 8, quantity: 1 }])),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(inventory[0].stock).toBe(10);
    expect(transactions[0].product.updateMany).not.toHaveBeenCalled();
    expect(transactions[0].order.create).not.toHaveBeenCalled();
  });

  it('restores stored item quantities when an order transitions to cancelled', async () => {
    inventory[0].stock = 8;
    storedOrders = [
      {
        id: 21,
        orderNumber: 'MAAD-TEST',
        status: 'PENDING',
        items: [{ productId: 8, quantity: 2 }],
      },
    ];

    await service.updateOrderStatus(21, 'CANCELLED');

    expect(inventory[0].stock).toBe(10);
    expect(storedOrders[0].status).toBe('CANCELLED');
    expect(transactions[0].product.updateMany).toHaveBeenCalledWith({
      where: {
        id: 8,
        stock: { lte: 2147483645 },
      },
      data: {
        stock: { increment: 2 },
      },
    });
  });

  it('allows a valid pending-to-processing transition', async () => {
    storedOrders = [
      {
        id: 21,
        orderNumber: 'MAAD-TEST',
        status: 'PENDING',
        items: [{ productId: 8, quantity: 2 }],
      },
    ];

    await service.updateOrderStatus(21, 'PROCESSING');

    expect(storedOrders[0].status).toBe('PROCESSING');
    expect(transactions[0].product.updateMany).not.toHaveBeenCalled();
  });

  it('rejects invalid transitions without changing order status or stock', async () => {
    inventory[0].stock = 8;
    storedOrders = [
      {
        id: 21,
        orderNumber: 'MAAD-TEST',
        status: 'SHIPPED',
        items: [{ productId: 8, quantity: 2 }],
      },
    ];

    await expect(
      service.updateOrderStatus(21, 'CANCELLED'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(inventory[0].stock).toBe(8);
    expect(storedOrders[0].status).toBe('SHIPPED');
    expect(transactions[0].product.updateMany).not.toHaveBeenCalled();
  });

  it('does not restore stock again for repeated cancellation requests', async () => {
    inventory[0].stock = 8;
    storedOrders = [
      {
        id: 21,
        orderNumber: 'MAAD-TEST',
        status: 'PENDING',
        items: [{ productId: 8, quantity: 2 }],
      },
    ];

    await service.updateOrderStatus(21, 'CANCELLED');
    await service.updateOrderStatus(21, 'CANCELLED');

    expect(inventory[0].stock).toBe(10);
    expect(
      transactions.reduce(
        (count, transaction) =>
          count + transaction.product.updateMany.mock.calls.length,
        0,
      ),
    ).toBe(1);
  });

  it('rejects reopening a cancelled order', async () => {
    inventory[0].stock = 10;
    storedOrders = [
      {
        id: 21,
        orderNumber: 'MAAD-TEST',
        status: 'CANCELLED',
        items: [{ productId: 8, quantity: 2 }],
      },
    ];

    await expect(
      service.updateOrderStatus(21, 'PROCESSING'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(inventory[0].stock).toBe(10);
    expect(storedOrders[0].status).toBe('CANCELLED');
  });

  it('rolls back cancellation if stock cannot be safely restored', async () => {
    inventory[0].stock = 2147483647;
    storedOrders = [
      {
        id: 21,
        orderNumber: 'MAAD-TEST',
        status: 'PENDING',
        items: [{ productId: 8, quantity: 2 }],
      },
    ];

    await expect(
      service.updateOrderStatus(21, 'CANCELLED'),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(inventory[0].stock).toBe(2147483647);
    expect(storedOrders[0].status).toBe('PENDING');
  });

  it('filters customer order history by the authenticated user ID', async () => {
    await service.getMyOrders(7);

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 7 },
      }),
    );
  });

  it('records an ORDER_PLACED stock movement for every deducted product', async () => {
    await service.createOrder(
      7,
      orderPayload([
        { id: 8, quantity: 2 },
        { id: 9, quantity: 1 },
      ]),
    );

    expect(movements).toEqual([
      expect.objectContaining({
        productId: 8,
        type: 'ORDER_PLACED',
        quantityChange: -2,
        previousStock: 10,
        resultingStock: 8,
        orderId: 100,
      }),
      expect.objectContaining({
        productId: 9,
        type: 'ORDER_PLACED',
        quantityChange: -1,
        previousStock: 5,
        resultingStock: 4,
        orderId: 100,
      }),
    ]);
  });

  it('writes no stock movement when the order is rolled back', async () => {
    await expect(
      service.createOrder(
        7,
        orderPayload([
          { id: 8, quantity: 1 },
          { id: 9, quantity: 50 },
        ]) as never,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(movements).toEqual([]);
    expect(inventory[0].stock).toBe(10);
  });

  it('records an ORDER_CANCELLED movement when stock is restored', async () => {
    inventory[0].stock = 8;
    storedOrders = [
      {
        id: 21,
        orderNumber: 'MAAD-TEST',
        status: 'PENDING',
        items: [{ productId: 8, quantity: 2 }],
      },
    ];
    await service.updateOrderStatus(21, 'CANCELLED');

    expect(movements).toEqual([
      expect.objectContaining({
        productId: 8,
        type: 'ORDER_CANCELLED',
        quantityChange: 2,
        previousStock: 8,
        resultingStock: 10,
        orderId: 21,
      }),
    ]);
  });

  it('refuses new orders while the Super Admin has paused them', async () => {
    settings = {
      acceptingOrders: false,
      ordersPausedMessage: 'Closed for Diwali.',
    };
    await expect(
      service.createOrder(7, orderPayload([{ id: 8, quantity: 1 }]) as never),
    ).rejects.toThrow('Closed for Diwali.');
    expect(inventory[0].stock).toBe(10);
    expect(storedOrders).toEqual([]);
  });

  it('rejects invalid order IDs before starting a transaction', async () => {
    await expect(
      service.updateOrderStatus(0, 'PROCESSING'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
