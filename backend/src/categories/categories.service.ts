import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  parsePagination,
  parseSearchTerm,
  toPaginatedResult,
  type RawQueryValue,
} from '../common/pagination';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateCategoryDto } from './categories.dto';

export const CATEGORY_SORTS = ['order', 'name', 'products'] as const;

/**
 * Storefront visibility rule for a deactivated category:
 *  - hidden from the menu, footer, home page category links and search
 *    suggestions, and its collection URL shows an "unavailable" page;
 *  - its products are NOT deleted or deactivated: direct product links,
 *    carts and existing orders keep working.
 * Deletion is not offered: these categories are referenced by products and
 * by fixed storefront routes, so deactivation is the safe alternative.
 */
const EDITABLE_FIELDS = [
  'displayName',
  'teluguName',
  'description',
  'imageUrl',
  'imagePublicId',
  'displayOrder',
  'isActive',
] as const;

type CategoryListQuery = {
  page?: RawQueryValue;
  limit?: RawQueryValue;
  search?: RawQueryValue;
  status?: RawQueryValue;
  sort?: RawQueryValue;
};

function parseId(value: unknown): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new BadRequestException('Invalid category ID.');
  }
  return id;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  private async productCounts() {
    const rows = await this.prisma.product.groupBy({
      by: ['category', 'isActive'],
      _count: { _all: true },
    });
    const counts = new Map<string, { total: number; active: number }>();
    for (const row of rows) {
      const entry = counts.get(row.category) ?? { total: 0, active: 0 };
      entry.total += row._count._all;
      if (row.isActive) entry.active += row._count._all;
      counts.set(row.category, entry);
    }
    return counts;
  }

  async list(query: CategoryListQuery) {
    const pagination = parsePagination({
      page: query.page ?? '1',
      limit: query.limit ?? '20',
    })!;
    const search = parseSearchTerm(query.search);
    const status = query.status ?? 'all';
    if (!['all', 'active', 'inactive'].includes(String(status))) {
      throw new BadRequestException(
        'status must be one of: all, active, inactive.',
      );
    }
    const sort = query.sort ?? 'order';
    if (!(CATEGORY_SORTS as readonly unknown[]).includes(sort)) {
      throw new BadRequestException(
        `sort must be one of: ${CATEGORY_SORTS.join(', ')}.`,
      );
    }

    const [categories, counts] = await Promise.all([
      this.prisma.category.findMany({
        where: {
          ...(status === 'active' ? { isActive: true } : {}),
          ...(status === 'inactive' ? { isActive: false } : {}),
          ...(search
            ? {
                OR: [
                  { name: { contains: search, mode: 'insensitive' } },
                  { displayName: { contains: search, mode: 'insensitive' } },
                  { teluguName: { contains: search } },
                  { slug: { contains: search.toLowerCase() } },
                ],
              }
            : {}),
        },
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      }),
      this.productCounts(),
    ]);

    // The category set is small and fixed, so sorting by product count and
    // paginating happen after the counts are attached.
    const rows = categories.map((category) => ({
      ...category,
      productCount: counts.get(category.name)?.total ?? 0,
      activeProductCount: counts.get(category.name)?.active ?? 0,
    }));
    if (sort === 'name')
      rows.sort((a, b) => a.displayName.localeCompare(b.displayName));
    if (sort === 'products')
      rows.sort((a, b) => b.productCount - a.productCount);

    return toPaginatedResult(
      rows.slice(pagination.skip, pagination.skip + pagination.take),
      rows.length,
      pagination,
    );
  }

  async get(idValue: unknown) {
    const id = parseId(idValue);
    const category = await this.prisma.category.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Category not found.');
    const counts = await this.productCounts();
    return {
      ...category,
      productCount: counts.get(category.name)?.total ?? 0,
      activeProductCount: counts.get(category.name)?.active ?? 0,
    };
  }

  async update(
    actorId: number,
    idValue: unknown,
    dto: UpdateCategoryDto,
    ipAddress?: string,
  ) {
    const id = parseId(idValue);
    const data: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (dto[field] !== undefined) data[field] = dto[field];
    }
    if (data.imageUrl === null) data.imagePublicId = null;
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Nothing to update.');
    }

    await this.prisma.$transaction(async (tx) => {
      const before = await tx.category.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Category not found.');

      if (typeof data.displayName === 'string') {
        const clash = await tx.category.findFirst({
          where: {
            id: { not: id },
            displayName: { equals: data.displayName, mode: 'insensitive' },
          },
          select: { id: true },
        });
        if (clash) {
          throw new ConflictException(
            'Another category already uses this display name.',
          );
        }
      }

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const [field, value] of Object.entries(data)) {
        const previous = (before as Record<string, unknown>)[field];
        if (previous !== value) changes[field] = { from: previous, to: value };
      }
      if (Object.keys(changes).length === 0) {
        return; // nothing changed: no write, no audit entry
      }

      await tx.category.update({ where: { id }, data });
      const action =
        'isActive' in changes
          ? data.isActive
            ? 'CATEGORY_ACTIVATED'
            : 'CATEGORY_DEACTIVATED'
          : 'CATEGORY_UPDATED';
      await tx.adminActivityLog.create({
        data: {
          actorId,
          action,
          targetType: 'Category',
          targetId: String(id),
          details: { category: before.name, changes } as Prisma.InputJsonValue,
          ipAddress: ipAddress?.slice(0, 64) ?? null,
        },
      });
    });
    return this.get(id);
  }

  /** Public: active categories in display order (storefront navigation). */
  publicList() {
    return this.prisma.category.findMany({
      where: { isActive: true },
      select: {
        name: true,
        slug: true,
        displayName: true,
        teluguName: true,
        description: true,
        imageUrl: true,
        displayOrder: true,
      },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
  }
}
