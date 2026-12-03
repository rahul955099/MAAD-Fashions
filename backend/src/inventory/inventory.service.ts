import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import {
  parsePagination,
  parseSearchTerm,
  toPaginatedResult,
  type RawQueryValue,
} from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import {
  MANUAL_MOVEMENT_TYPES,
  STOCK_STATUSES,
  planAdjustment,
  stockStatus,
  type ManualMovementType,
  type StockStatus,
} from './stock-rules';

export const INVENTORY_SORTS = [
  'name_asc',
  'name_desc',
  'stock_asc',
  'stock_desc',
  'updated_desc',
] as const;
type InventorySort = (typeof INVENTORY_SORTS)[number];

const MOVEMENT_TYPES = [
  ...MANUAL_MOVEMENT_TYPES,
  'ORDER_PLACED',
  'ORDER_CANCELLED',
] as const;

export type InventoryListQuery = {
  page?: RawQueryValue;
  limit?: RawQueryValue;
  search?: RawQueryValue;
  category?: RawQueryValue;
  status?: RawQueryValue;
  active?: RawQueryValue;
  sort?: RawQueryValue;
};

function parseChoice<T extends string>(
  value: RawQueryValue,
  name: string,
  choices: readonly T[],
): T | undefined {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !choices.includes(value as T)) {
    throw new BadRequestException(
      `${name} must be one of: ${choices.join(', ')}.`,
    );
  }
  return value as T;
}

function parseId(value: unknown, name = 'Product'): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new BadRequestException(`Invalid ${name.toLowerCase()} ID.`);
  }
  return id;
}

const productSelect = {
  id: true,
  name: true,
  category: true,
  subCategory: true,
  stock: true,
  lowStockThreshold: true,
  isActive: true,
  updatedAt: true,
  images: {
    select: { url: true, altText: true },
    orderBy: { id: 'asc' },
    take: 1,
  },
  stockMovements: {
    select: { createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 1,
  },
} satisfies Prisma.ProductSelect;

type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>;

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  private statusWhere(status: StockStatus): Prisma.ProductWhereInput {
    const threshold = this.prisma.product.fields.lowStockThreshold;
    switch (status) {
      case 'out_of_stock':
        return { stock: { lte: 0 } };
      case 'low_stock':
        return { AND: [{ stock: { gt: 0 } }, { stock: { lte: threshold } }] };
      default:
        return { stock: { gt: threshold } };
    }
  }

  private async categoryLabels() {
    const categories = await this.prisma.category.findMany({
      select: { name: true, displayName: true, teluguName: true },
    });
    return new Map(categories.map((category) => [category.name, category]));
  }

  private present(
    product: ProductRow,
    labels: Map<string, { displayName: string; teluguName: string | null }>,
  ) {
    const { images, stockMovements, ...rest } = product;
    const label = labels.get(product.category);
    return {
      ...rest,
      categoryDisplayName: label?.displayName ?? product.category,
      categoryTeluguName: label?.teluguName ?? null,
      image: images[0] ?? null,
      status: stockStatus(product.stock, product.lowStockThreshold),
      lastMovementAt: stockMovements[0]?.createdAt ?? null,
    };
  }

  async list(query: InventoryListQuery) {
    const pagination = parsePagination({
      page: query.page ?? '1',
      limit: query.limit ?? '20',
    })!;
    const search = parseSearchTerm(query.search);
    const status = parseChoice(query.status, 'status', STOCK_STATUSES);
    const active = parseChoice(query.active, 'active', [
      'all',
      'active',
      'inactive',
    ] as const);
    const sort: InventorySort =
      parseChoice(query.sort, 'sort', INVENTORY_SORTS) ?? 'name_asc';
    const labels = await this.categoryLabels();
    const category = parseSearchTerm(query.category, 'category');
    if (category && !labels.has(category)) {
      throw new BadRequestException(
        `category must be one of: ${[...labels.keys()].join(', ')}.`,
      );
    }

    const where: Prisma.ProductWhereInput = {
      AND: [
        search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                ...(/^#?\d{1,9}$/.test(search)
                  ? [{ id: Number(search.replace('#', '')) }]
                  : []),
              ],
            }
          : {},
        category ? { category } : {},
        status ? this.statusWhere(status) : {},
        active === 'active'
          ? { isActive: true }
          : active === 'inactive'
            ? { isActive: false }
            : {},
      ],
    };

    const orderBy: Prisma.ProductOrderByWithRelationInput[] = {
      name_asc: [{ name: 'asc' as const }],
      name_desc: [{ name: 'desc' as const }],
      stock_asc: [{ stock: 'asc' as const }, { name: 'asc' as const }],
      stock_desc: [{ stock: 'desc' as const }, { name: 'asc' as const }],
      updated_desc: [{ updatedAt: 'desc' as const }],
    }[sort];

    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        select: productSelect,
        orderBy: [...orderBy, { id: 'asc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
    ]);

    return toPaginatedResult(
      rows.map((row) => this.present(row, labels)),
      total,
      pagination,
    );
  }

  /** Inventory KPIs, all calculated from PostgreSQL (active products only). */
  async summary() {
    const active = { isActive: true };
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [
      activeProducts,
      units,
      outOfStock,
      lowStock,
      inStock,
      adjusted,
      movements,
      categories,
    ] = await Promise.all([
      this.prisma.product.count({ where: active }),
      this.prisma.product.aggregate({ _sum: { stock: true }, where: active }),
      this.prisma.product.count({
        where: { ...active, ...this.statusWhere('out_of_stock') },
      }),
      this.prisma.product.count({
        where: { ...active, ...this.statusWhere('low_stock') },
      }),
      this.prisma.product.count({
        where: { ...active, ...this.statusWhere('in_stock') },
      }),
      this.prisma.stockMovement.findMany({
        where: { type: { in: [...MANUAL_MOVEMENT_TYPES] } },
        distinct: ['productId'],
        select: { productId: true },
      }),
      this.prisma.stockMovement.groupBy({
        by: ['type'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
        _sum: { quantityChange: true },
      }),
      this.prisma.category.findMany({
        select: { name: true, displayName: true },
        orderBy: { displayOrder: 'asc' },
      }),
    ]);

    return {
      activeProducts,
      totalUnits: units._sum.stock ?? 0,
      inStock,
      lowStock,
      outOfStock,
      productsWithAdjustments: adjusted.length,
      movementsLast30Days: MOVEMENT_TYPES.map((type) => {
        const row = movements.find((entry) => entry.type === type);
        return {
          type,
          count: row?._count._all ?? 0,
          netUnits: row?._sum.quantityChange ?? 0,
        };
      }),
      categories,
      statusRule:
        'Out of stock: 0. Low stock: 1 to the product threshold. In stock: above the threshold.',
    };
  }

  async getProduct(productId: unknown) {
    const id = parseId(productId);
    const [row, labels] = await Promise.all([
      this.prisma.product.findUnique({ where: { id }, select: productSelect }),
      this.categoryLabels(),
    ]);
    if (!row) throw new NotFoundException('Product not found.');
    return this.present(row, labels);
  }

  async movements(
    productId: unknown,
    query: {
      page?: RawQueryValue;
      limit?: RawQueryValue;
      type?: RawQueryValue;
    },
  ) {
    const id = parseId(productId);
    const pagination = parsePagination({
      page: query.page ?? '1',
      limit: query.limit ?? '20',
    })!;
    const type = parseChoice(query.type, 'type', MOVEMENT_TYPES);
    const exists = await this.prisma.product.count({ where: { id } });
    if (!exists) throw new NotFoundException('Product not found.');

    const where: Prisma.StockMovementWhereInput = {
      productId: id,
      ...(type ? { type } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.stockMovement.count({ where }),
      this.prisma.stockMovement.findMany({
        where,
        select: {
          id: true,
          type: true,
          quantityChange: true,
          previousStock: true,
          resultingStock: true,
          reason: true,
          orderId: true,
          createdAt: true,
          actor: { select: { id: true, name: true, role: true } },
          product: { select: { id: true, name: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
    ]);
    return toPaginatedResult(items, total, pagination);
  }

  /**
   * Manual stock change. One transaction: the product row is locked
   * (SELECT ... FOR UPDATE), so concurrent changes are applied one after the
   * other; the new stock, the movement and the audit entry are written
   * together or not at all.
   */
  async adjust(
    actorId: number,
    productId: unknown,
    request: {
      type: ManualMovementType;
      quantity: number;
      reason: string;
      expectedStock?: number;
    },
    ipAddress?: string,
  ) {
    const id = parseId(productId);
    const reason = request.reason.trim();

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { id: number; name: string; stock: number }[]
      >`SELECT id, name, stock FROM "Product" WHERE id = ${id} FOR UPDATE`;
      const product = locked[0];
      if (!product) throw new NotFoundException('Product not found.');

      const plan = planAdjustment(product.stock, request);

      await tx.product.update({
        where: { id },
        data: { stock: plan.resultingStock },
      });
      const movement = await tx.stockMovement.create({
        data: {
          productId: id,
          type: request.type,
          quantityChange: plan.quantityChange,
          previousStock: plan.previousStock,
          resultingStock: plan.resultingStock,
          reason,
          actorId,
        },
      });
      await tx.adminActivityLog.create({
        data: {
          actorId,
          action: `INVENTORY_${request.type}`,
          targetType: 'Product',
          targetId: String(id),
          details: {
            productName: product.name,
            previousStock: plan.previousStock,
            resultingStock: plan.resultingStock,
            quantityChange: plan.quantityChange,
            reason,
            movementId: movement.id,
          },
          ipAddress: ipAddress?.slice(0, 64) ?? null,
        },
      });

      return {
        productId: id,
        stock: plan.resultingStock,
        movement,
      };
    });
  }

  async updateThreshold(
    actorId: number,
    productId: unknown,
    lowStockThreshold: number,
    ipAddress?: string,
  ) {
    const id = parseId(productId);
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.product.findUnique({
        where: { id },
        select: { name: true, lowStockThreshold: true, stock: true },
      });
      if (!before) throw new NotFoundException('Product not found.');
      if (before.lowStockThreshold === lowStockThreshold) {
        return { productId: id, lowStockThreshold, changed: false };
      }
      await tx.product.update({ where: { id }, data: { lowStockThreshold } });
      await tx.adminActivityLog.create({
        data: {
          actorId,
          action: 'INVENTORY_THRESHOLD_UPDATED',
          targetType: 'Product',
          targetId: String(id),
          details: {
            productName: before.name,
            from: before.lowStockThreshold,
            to: lowStockThreshold,
          },
          ipAddress: ipAddress?.slice(0, 64) ?? null,
        },
      });
      return {
        productId: id,
        lowStockThreshold,
        status: stockStatus(before.stock, lowStockThreshold),
        changed: true,
      };
    });
  }
}
