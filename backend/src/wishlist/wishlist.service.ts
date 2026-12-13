import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  hiddenCategoryNames,
  isPubliclyAvailable,
  publicProductWhere,
} from '../categories/category-visibility';
import { PrismaService } from '../prisma/prisma.service';
import { MAX_WISHLIST_ITEMS } from './wishlist.dto';

const PRODUCT_SELECT = {
  id: true,
  name: true,
  teluguName: true,
  price: true,
  salePrice: true,
  category: true,
  subCategory: true,
  sizes: true,
  stock: true,
  isActive: true,
  images: {
    orderBy: { createdAt: 'asc' as const },
    take: 1,
    select: { url: true, altText: true },
  },
};

/**
 * A customer's wishlist, stored per account. Every query is scoped to the
 * signed-in user's id, so one customer can never read or change another's.
 * Draft products and products in a hidden category stay in the list but are
 * marked unavailable; they are never added.
 */
@Injectable()
export class WishlistService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: number) {
    const [rows, hiddenCategories] = await Promise.all([
      this.prisma.wishlistItem.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MAX_WISHLIST_ITEMS,
        select: {
          productId: true,
          createdAt: true,
          product: { select: PRODUCT_SELECT },
        },
      }),
      hiddenCategoryNames(this.prisma),
    ]);

    return {
      items: rows.map((row) => ({
        productId: row.productId,
        addedAt: row.createdAt,
        available: isPubliclyAvailable(row.product, hiddenCategories),
        product: {
          ...row.product,
          price: Number(row.product.price),
          salePrice:
            row.product.salePrice == null
              ? null
              : Number(row.product.salePrice),
          image: row.product.images[0]?.url ?? null,
        },
      })),
    };
  }

  async add(userId: number, productId: number) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, isActive: true, category: true },
    });
    if (
      !product ||
      !isPubliclyAvailable(product, await hiddenCategoryNames(this.prisma))
    ) {
      throw new NotFoundException('Product not found');
    }

    const existing = await this.prisma.wishlistItem.findUnique({
      where: { userId_productId: { userId, productId } },
      select: { id: true },
    });
    if (!existing) {
      const count = await this.prisma.wishlistItem.count({ where: { userId } });
      if (count >= MAX_WISHLIST_ITEMS) {
        throw new BadRequestException(
          `A wishlist can hold up to ${MAX_WISHLIST_ITEMS} items.`,
        );
      }
      // skipDuplicates: a parallel add of the same product is not an error.
      await this.prisma.wishlistItem.createMany({
        data: [{ userId, productId }],
        skipDuplicates: true,
      });
    }

    return this.list(userId);
  }

  async merge(userId: number, productIds: number[]) {
    const unique = [...new Set(productIds)];
    if (unique.length > 0) {
      const hiddenCategories = await hiddenCategoryNames(this.prisma);
      const [products, count] = await Promise.all([
        this.prisma.product.findMany({
          where: {
            AND: [{ id: { in: unique } }, publicProductWhere(hiddenCategories)],
          },
          select: { id: true },
        }),
        this.prisma.wishlistItem.count({ where: { userId } }),
      ]);
      const room = Math.max(0, MAX_WISHLIST_ITEMS - count);
      const data = products
        .slice(0, room)
        .map((product) => ({ userId, productId: product.id }));
      if (data.length > 0) {
        await this.prisma.wishlistItem.createMany({
          data,
          skipDuplicates: true,
        });
      }
    }
    return this.list(userId);
  }

  async clear(userId: number) {
    await this.prisma.wishlistItem.deleteMany({ where: { userId } });
    return { items: [] };
  }

  async remove(userId: number, productId: number) {
    await this.prisma.wishlistItem.deleteMany({
      where: { userId, productId },
    });
    return this.list(userId);
  }
}
