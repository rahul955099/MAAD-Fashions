import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';

import { PrismaService } from '../prisma/prisma.service';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../generated/prisma/enums';
import { CreateOrderDto } from './dto/create-order.dto';
import { Prisma } from '../generated/prisma/client';
import {
  hiddenCategoryNames,
  isPubliclyAvailable,
  publicProductConditions,
} from '../categories/category-visibility';
import {
  PaginationQuery,
  RawQueryValue,
  parsePagination,
  parseSearchTerm,
  toPaginatedResult,
} from '../common/pagination';
import {
  DEFAULT_ORDERS_PAUSED_MESSAGE,
  SETTINGS_ID,
} from '../settings/store-policies';
import { MailService } from '../mail/mail.service';
import { orderPlacedEmail, orderStatusEmail } from './order-emails';
import { resolveOrderSize } from '../products/product-sizes';
import { effectiveUnitPrice } from '../products/product-pricing';

const ORDER_DETAIL_INCLUDE = {
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
    },
  },
  items: {
    include: {
      product: {
        include: {
          images: true,
        },
      },
    },
  },
  payment: true,
} as const;

export type OrderListQuery = PaginationQuery & {
  search?: RawQueryValue;
  status?: RawQueryValue;
  /** Payment label shown in the admin list: paid, failed or pending. */
  payment?: RawQueryValue;
};

/** Admin payment filter values. "pending" is everything not paid or failed. */
const PAYMENT_FILTERS = ['paid', 'failed', 'pending'] as const;

const MAX_ORDER_AMOUNT_CENTS = 9_999_999_999;

// Customers may cancel their own order only before it is being processed.
export const CUSTOMER_CANCELLABLE_STATUSES: readonly OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
];

type RequestedItem = { id: number; quantity: number; size?: string | null };

/**
 * Validates item IDs and quantities and totals the quantity per product
 * (a product may appear on several lines with different sizes).
 */
function collectRequestedQuantities(
  items: readonly RequestedItem[],
): Map<number, number> {
  const requestedQuantities = new Map<number, number>();

  for (const item of items) {
    const productId = item.id;
    const quantity = item.quantity;

    if (!Number.isSafeInteger(productId) || productId < 1) {
      throw new BadRequestException('Invalid product ID.');
    }

    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new BadRequestException('Quantity must be between 1 and 99.');
    }

    const requestedQuantity =
      (requestedQuantities.get(productId) ?? 0) + quantity;

    if (requestedQuantity > 99) {
      throw new BadRequestException('Quantity must be between 1 and 99.');
    }

    requestedQuantities.set(productId, requestedQuantity);
  }

  return requestedQuantities;
}

function normalizeSize(size: unknown): string | null {
  if (typeof size !== 'string') {
    return null;
  }
  const trimmed = size.trim();
  return trimmed ? trimmed.slice(0, 20) : null;
}

function toCents(price: unknown): number {
  const cents = Math.round(Number(price) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new ConflictException('Product price is invalid.');
  }
  return cents;
}

const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING]: [
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.CONFIRMED]: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
  [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED, OrderStatus.CANCELLED],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.CANCELLED]: [],
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  // A repeated submission (double click, network retry, second tab) with the
  // same key returns the order that was already placed, without taking stock
  // again.
  private findOrderByIdempotencyKey(userId: number, idempotencyKey: string) {
    return this.prisma.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: ORDER_DETAIL_INCLUDE,
    });
  }

  // ============================================================
  // CREATE ORDER
  // ============================================================
  async createOrder(userId: number, data: CreateOrderDto) {
    const idempotencyKey = data?.idempotencyKey ?? null;
    if (idempotencyKey) {
      const existing = await this.findOrderByIdempotencyKey(
        userId,
        idempotencyKey,
      );
      if (existing) return existing;
    }

    let placedOrder: Awaited<ReturnType<OrdersService['placeOrder']>>;
    try {
      placedOrder = await this.placeOrder(userId, data, idempotencyKey);
    } catch (error) {
      // Two submissions with the same key raced: the loser's transaction is
      // rolled back (no stock taken) and it returns the winner's order.
      if (
        idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.findOrderByIdempotencyKey(
          userId,
          idempotencyKey,
        );
        if (existing) return existing;
      }
      throw error;
    }

    // After commit, best effort: a mail problem never affects the order.
    void this.mail.send(orderPlacedEmail(placedOrder));
    return placedOrder;
  }

  private async placeOrder(
    userId: number,
    data: CreateOrderDto,
    idempotencyKey: string | null,
  ) {
    if (!data?.customer) {
      throw new BadRequestException('Customer details are required.');
    }

    if (!data?.items || !Array.isArray(data.items) || data.items.length === 0) {
      throw new BadRequestException('Order must contain at least one item.');
    }

    const customer = data.customer;

    if (
      !customer.name ||
      !customer.email ||
      !customer.phone ||
      !customer.address ||
      !customer.city ||
      !customer.state ||
      !customer.pincode
    ) {
      throw new BadRequestException('All delivery details are required.');
    }

    const paymentMethodByName: Record<string, PaymentMethod> = {
      COD: PaymentMethod.COD,
    };
    const paymentMethod = paymentMethodByName[data.paymentMethod];

    if (!paymentMethod) {
      throw new BadRequestException('Invalid payment method.');
    }

    // ----------------------------------------------------------
    // Check products and calculate the real total from database
    // ----------------------------------------------------------

    const requestedQuantities = collectRequestedQuantities(data.items);

    const productIds = [...requestedQuantities.keys()];
    const orderNumber = `MAAD-${randomUUID()
      .replace(/-/g, '')
      .slice(0, 12)
      .toUpperCase()}`;

    return this.prisma.$transaction(async (transaction) => {
      // Store setting (Super Admin): new orders can be paused temporarily.
      const settings = await transaction.storeSettings.findUnique({
        where: { id: SETTINGS_ID },
        select: { acceptingOrders: true, ordersPausedMessage: true },
      });
      if (settings && !settings.acceptingOrders) {
        throw new ConflictException(
          settings.ordersPausedMessage ?? DEFAULT_ORDERS_PAUSED_MESSAGE,
        );
      }

      // Draft products and products in a hidden category cannot be bought.
      const hiddenCategories = await hiddenCategoryNames(transaction);
      const products = await transaction.product.findMany({
        where: {
          AND: [
            { id: { in: productIds } },
            ...publicProductConditions(hiddenCategories),
          ],
        },
      });

      if (products.length !== productIds.length) {
        throw new BadRequestException('One or more products are unavailable.');
      }

      const productsById = new Map(
        products.map((product) => [product.id, product]),
      );
      let totalAmountCents = 0;

      const orderItems = data.items.map((item) => {
        const product = productsById.get(item.id);
        if (!product || !product.isActive) {
          throw new BadRequestException(
            'One or more products are unavailable.',
          );
        }

        const unitPrice = effectiveUnitPrice(product);
        const priceCents = Math.round(Number(unitPrice) * 100);
        const lineTotalCents = priceCents * item.quantity;

        if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
          throw new ConflictException('Product price is invalid.');
        }

        if (
          !Number.isSafeInteger(lineTotalCents) ||
          totalAmountCents + lineTotalCents > MAX_ORDER_AMOUNT_CENTS
        ) {
          throw new BadRequestException(
            'Order total exceeds the supported amount.',
          );
        }

        totalAmountCents += lineTotalCents;

        // The size must be one the product is offered in (ignored for
        // products without sizes).
        const resolved = resolveOrderSize(product.sizes, item.size);
        if (resolved.issue) {
          throw new BadRequestException(`${product.name}: ${resolved.issue}`);
        }

        return {
          productId: product.id,
          quantity: item.quantity,
          price: unitPrice,
          size: resolved.size,
        };
      });
      const totalAmount = (totalAmountCents / 100).toFixed(2);
      const deductions: {
        productId: number;
        quantity: number;
        resultingStock: number;
      }[] = [];

      for (const [productId, quantity] of [...requestedQuantities].sort(
        ([leftId], [rightId]) => leftId - rightId,
      )) {
        const deduction = await transaction.product.updateMany({
          where: {
            id: productId,
            isActive: true,
            stock: { gte: quantity },
          },
          data: {
            stock: { decrement: quantity },
          },
        });

        if (deduction.count !== 1) {
          throw new BadRequestException(
            'One or more products do not have sufficient stock.',
          );
        }

        // The row is now locked by this transaction, so this is the exact
        // stock after the deduction (recorded in the inventory history).
        const after = await transaction.product.findUnique({
          where: { id: productId },
          select: { stock: true },
        });
        deductions.push({
          productId,
          quantity,
          resultingStock: after?.stock ?? 0,
        });
      }

      const createdOrder = await transaction.order.create({
        data: {
          orderNumber,
          userId,
          idempotencyKey,
          status: OrderStatus.PENDING,
          totalAmount,
          shippingName: customer.name,
          shippingPhone: customer.phone,
          shippingEmail: customer.email,
          address: customer.address,
          city: customer.city,
          state: customer.state,
          postalCode: customer.pincode,
          items: {
            create: orderItems,
          },
          payment: {
            create: {
              amount: totalAmount,
              method: paymentMethod,
              status: PaymentStatus.PENDING,
            },
          },
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          items: {
            include: {
              product: {
                include: {
                  images: true,
                },
              },
            },
          },
          payment: true,
        },
      });

      await transaction.stockMovement.createMany({
        data: deductions.map((entry) => ({
          productId: entry.productId,
          type: 'ORDER_PLACED' as const,
          quantityChange: -entry.quantity,
          previousStock: entry.resultingStock + entry.quantity,
          resultingStock: entry.resultingStock,
          reason: `Order ${orderNumber} placed`,
          orderId: createdOrder.id,
        })),
      });

      return createdOrder;
    });
  }

  // ============================================================
  // GET ALL ORDERS
  // ============================================================
  // Without `page`/`limit` this returns the full array (original behaviour).
  // With either, it returns a paginated envelope.
  async getAllOrders(query: OrderListQuery = {}) {
    const pagination = parsePagination(query);
    const where = this.buildAdminListWhere(query);
    const include = {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
        },
      },

      items: {
        include: {
          product: {
            include: {
              images: true,
            },
          },
        },
      },

      payment: true,
    };

    if (pagination) {
      const [total, items, groups] = await Promise.all([
        this.prisma.order.count({ where }),
        this.prisma.order.findMany({
          where,
          include,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: pagination.skip,
          take: pagination.take,
        }),
        // Store-wide totals per status for the summary cards (unfiltered).
        this.prisma.order.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
      ]);

      const statusCounts = Object.fromEntries(
        Object.values(OrderStatus).map((status) => [status, 0]),
      ) as Record<OrderStatus, number>;
      for (const group of groups) {
        statusCounts[group.status] = group._count._all;
      }

      return { ...toPaginatedResult(items, total, pagination), statusCounts };
    }

    const orders = await this.prisma.order.findMany({
      ...(where ? { where } : {}),
      include,

      orderBy: {
        createdAt: 'desc',
      },
    });

    return orders;
  }

  private buildAdminListWhere(
    query: OrderListQuery,
  ): Prisma.OrderWhereInput | undefined {
    const search = parseSearchTerm(query.search);
    const statusFilter = parseSearchTerm(query.status, 'status');
    const conditions: Prisma.OrderWhereInput[] = [];

    if (statusFilter) {
      const status = Object.values(OrderStatus).find(
        (candidate) => candidate === statusFilter.toUpperCase(),
      );

      if (!status) {
        throw new BadRequestException(
          `status must be one of: ${Object.values(OrderStatus).join(', ')}.`,
        );
      }

      conditions.push({ status });
    }

    const paymentFilter = parseSearchTerm(query.payment, 'payment');
    if (paymentFilter) {
      const payment = PAYMENT_FILTERS.find(
        (candidate) => candidate === paymentFilter.toLowerCase(),
      );
      if (!payment) {
        throw new BadRequestException(
          `payment must be one of: ${PAYMENT_FILTERS.join(', ')}.`,
        );
      }
      if (payment === 'paid') {
        conditions.push({ payment: { is: { status: 'PAID' } } });
      } else if (payment === 'failed') {
        conditions.push({ payment: { is: { status: 'FAILED' } } });
      } else {
        // Same rule as the admin page label: no payment record, or any
        // status other than paid or failed, shows as "Pending".
        conditions.push({
          OR: [
            { payment: { is: null } },
            { payment: { is: { status: { notIn: ['PAID', 'FAILED'] } } } },
          ],
        });
      }
    }

    if (search) {
      conditions.push({
        OR: [
          { orderNumber: { contains: search, mode: 'insensitive' } },
          { shippingName: { contains: search, mode: 'insensitive' } },
          { shippingEmail: { contains: search, mode: 'insensitive' } },
          { shippingPhone: { contains: search } },
        ],
      });
    }

    if (conditions.length === 0) {
      return undefined;
    }

    return conditions.length === 1 ? conditions[0] : { AND: conditions };
  }

  // ============================================================
  // GET CUSTOMER ORDERS
  // ============================================================
  async getMyOrders(userId: number) {
    return this.prisma.order.findMany({
      where: {
        userId,
      },

      include: {
        items: {
          include: {
            product: {
              include: {
                images: true,
              },
            },
          },
        },

        payment: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // ============================================================
  // QUOTE (server-side cart pricing; creates nothing)
  // ============================================================
  async quoteOrder(items: readonly RequestedItem[]) {
    // (Array.isArray would widen a readonly array to any[]; the DTO already
    // guarantees an array, so only emptiness is checked here.)
    if (!items?.length) {
      throw new BadRequestException('Order must contain at least one item.');
    }

    const requestedQuantities = collectRequestedQuantities(items);
    const settings = await this.prisma.storeSettings.findUnique({
      where: { id: SETTINGS_ID },
      select: { acceptingOrders: true, ordersPausedMessage: true },
    });
    const acceptingOrders = settings?.acceptingOrders ?? true;
    const [products, hiddenCategories] = await Promise.all([
      this.prisma.product.findMany({
        where: { id: { in: [...requestedQuantities.keys()] } },
        select: {
          id: true,
          name: true,
          price: true,
          salePrice: true,
          stock: true,
          isActive: true,
          category: true,
          sizes: true,
        },
      }),
      hiddenCategoryNames(this.prisma),
    ]);
    const productsById = new Map(
      products.map((product) => [product.id, product]),
    );

    let subtotalCents = 0;
    const lines = items.map((item) => {
      const product = productsById.get(item.id);
      const size = normalizeSize(item.size);

      if (!product || !isPubliclyAvailable(product, hiddenCategories)) {
        return {
          productId: item.id,
          name: product?.name ?? null,
          size,
          sizes: [],
          quantity: item.quantity,
          unitPrice: null,
          lineTotal: null,
          stock: 0,
          available: false,
          issue: 'This product is no longer available.',
        };
      }

      const unitPriceCents = toCents(effectiveUnitPrice(product));
      const lineTotalCents = unitPriceCents * item.quantity;
      const totalRequested = requestedQuantities.get(product.id) ?? 0;
      const inStock = product.stock >= totalRequested;
      const resolved = resolveOrderSize(product.sizes, item.size);
      subtotalCents += lineTotalCents;

      return {
        productId: product.id,
        name: product.name,
        size: resolved.issue ? size : resolved.size,
        // Sizes this product is offered in, so the bag can offer a choice.
        sizes: product.sizes,
        quantity: item.quantity,
        unitPrice: unitPriceCents / 100,
        lineTotal: lineTotalCents / 100,
        stock: product.stock,
        available: inStock && !resolved.issue,
        issue: !inStock
          ? product.stock === 0
            ? 'Out of stock.'
            : `Only ${product.stock} left in stock.`
          : resolved.issue,
      };
    });

    if (subtotalCents > MAX_ORDER_AMOUNT_CENTS) {
      throw new BadRequestException(
        'Order total exceeds the supported amount.',
      );
    }

    return {
      items: lines,
      subtotal: subtotalCents / 100,
      // COD launch: no shipping fees, taxes or discounts are applied yet.
      total: subtotalCents / 100,
      currency: 'INR',
      paymentMethod: PaymentMethod.COD,
      valid: lines.every((line) => line.available),
      acceptingOrders,
      ordersPausedMessage: acceptingOrders
        ? null
        : (settings?.ordersPausedMessage ?? DEFAULT_ORDERS_PAUSED_MESSAGE),
    };
  }

  // ============================================================
  // CUSTOMER - CANCEL OWN ORDER
  // ============================================================
  async cancelMyOrder(userId: number, id: number) {
    return this.updateOrderStatus(id, OrderStatus.CANCELLED, {
      userId,
      allowedFrom: CUSTOMER_CANCELLABLE_STATUSES,
      notAllowedMessage:
        'This order can no longer be cancelled. Please contact MAAD Fashions.',
    });
  }

  // ============================================================
  // UPDATE ORDER STATUS
  // ============================================================
  async updateOrderStatus(
    id: number,
    status: string,
    constraints: {
      // Restrict to orders owned by this user (404 otherwise).
      userId?: number;
      // Only allow the change from these current statuses.
      allowedFrom?: readonly OrderStatus[];
      notAllowedMessage?: string;
      // Staff member making the change (recorded in the activity log).
      actorId?: number;
      ipAddress?: string;
    } = {},
  ) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid order ID.');
    }

    const normalizedStatus = String(status).toUpperCase();
    const orderStatus = Object.values(OrderStatus).find(
      (candidate) => candidate === normalizedStatus,
    );

    if (!orderStatus) {
      throw new BadRequestException('Invalid order status.');
    }

    let previousStatus: OrderStatus | null = null;
    const result = await this.prisma.$transaction(async (transaction) => {
      const existingOrder = await transaction.order.findUnique({
        where: { id },
        include: {
          items: {
            select: {
              productId: true,
              quantity: true,
            },
          },
        },
      });

      if (
        !existingOrder ||
        (constraints.userId !== undefined &&
          existingOrder.userId !== constraints.userId)
      ) {
        // Other customers' orders are reported as not found, not forbidden,
        // so order IDs cannot be probed.
        throw new NotFoundException('Order not found.');
      }

      if (
        constraints.allowedFrom &&
        !constraints.allowedFrom.includes(existingOrder.status)
      ) {
        throw new BadRequestException(
          constraints.notAllowedMessage ??
            'This order status cannot be changed.',
        );
      }

      if (
        existingOrder.status !== orderStatus &&
        !ORDER_STATUS_TRANSITIONS[existingOrder.status].includes(orderStatus)
      ) {
        throw new BadRequestException(
          `Order cannot transition from ${existingOrder.status} to ${orderStatus}.`,
        );
      }

      if (existingOrder.status !== OrderStatus.CANCELLED) {
        const statusUpdate = await transaction.order.updateMany({
          where: {
            id,
            status: existingOrder.status,
          },
          data: { status: orderStatus },
        });

        if (statusUpdate.count !== 1) {
          throw new BadRequestException(
            'Order status changed while processing. Please retry.',
          );
        }

        if (existingOrder.status !== orderStatus) {
          previousStatus = existingOrder.status;
          if (constraints.actorId !== undefined) {
            await transaction.adminActivityLog.create({
              data: {
                actorId: constraints.actorId,
                action: 'ORDER_STATUS_UPDATED',
                targetType: 'Order',
                targetId: String(existingOrder.id),
                details: {
                  orderNumber: existingOrder.orderNumber,
                  from: existingOrder.status,
                  to: orderStatus,
                },
                ipAddress: constraints.ipAddress?.slice(0, 64) ?? null,
              },
            });
          }
        }

        if (orderStatus === OrderStatus.CANCELLED) {
          const restoredQuantities = new Map<number, number>();
          for (const item of existingOrder.items) {
            if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
              throw new ConflictException(
                'Stored order quantities prevent safe stock restoration.',
              );
            }

            restoredQuantities.set(
              item.productId,
              (restoredQuantities.get(item.productId) ?? 0) + item.quantity,
            );
          }

          for (const [productId, quantity] of [...restoredQuantities].sort(
            ([leftId], [rightId]) => leftId - rightId,
          )) {
            const restoration = await transaction.product.updateMany({
              where: {
                id: productId,
                stock: { lte: 2147483647 - quantity },
              },
              data: {
                stock: { increment: quantity },
              },
            });

            if (restoration.count !== 1) {
              throw new ConflictException(
                'Stock could not be restored for the cancelled order.',
              );
            }

            const after = await transaction.product.findUnique({
              where: { id: productId },
              select: { stock: true },
            });
            const resultingStock = after?.stock ?? quantity;
            await transaction.stockMovement.create({
              data: {
                productId,
                type: 'ORDER_CANCELLED',
                quantityChange: quantity,
                previousStock: resultingStock - quantity,
                resultingStock,
                reason: `Order ${existingOrder.orderNumber} cancelled`,
                orderId: existingOrder.id,
              },
            });
          }
        }
      }

      const updatedOrder = await transaction.order.findUnique({
        where: { id },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
            },
          },
          items: {
            include: {
              product: {
                include: {
                  images: true,
                },
              },
            },
          },
          payment: true,
        },
      });

      if (!updatedOrder) {
        throw new NotFoundException('Order not found.');
      }

      return updatedOrder;
    });

    // After commit, best effort: tell the customer about the new status.
    if (previousStatus !== null) {
      void this.mail.send(
        orderStatusEmail(result, {
          byCustomer: constraints.userId !== undefined,
        }),
      );
    }
    return result;
  }
}
