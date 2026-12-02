import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import {
  PaginationQuery,
  RawQueryValue,
  parsePagination,
  parseSearchTerm,
  toPaginatedResult,
} from '../common/pagination';

export type CustomerListQuery = PaginationQuery & {
  search?: RawQueryValue;
};

const CUSTOMER_LIST_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  createdAt: true,
  updatedAt: true,

  orders: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      totalAmount: true,
      createdAt: true,
    },
    orderBy: {
      createdAt: 'desc',
    },
  },

  _count: {
    select: {
      orders: true,
      customOrders: true,
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  // ============================================================
  // GET ALL CUSTOMERS
  // ============================================================

  // Without `page`/`limit` this returns the full array (original behaviour).
  // With either, it returns a paginated envelope.
  async getAllCustomers(query: CustomerListQuery = {}) {
    const pagination = parsePagination(query);
    const search = parseSearchTerm(query.search);

    // The CUSTOMER role filter is always applied at the top level, so a
    // search can never widen the result to administrator accounts.
    const where: Prisma.UserWhereInput = search
      ? {
          role: 'CUSTOMER',
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search } },
          ],
        }
      : { role: 'CUSTOMER' };

    if (pagination) {
      const [total, items] = await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.findMany({
          where,
          select: CUSTOMER_LIST_SELECT,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: pagination.skip,
          take: pagination.take,
        }),
      ]);

      return toPaginatedResult(items, total, pagination);
    }

    return this.prisma.user.findMany({
      where,
      select: CUSTOMER_LIST_SELECT,
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // ============================================================
  // GET CUSTOMER BY ID
  // ============================================================

  async getCustomerById(id: number) {
    const customer = await this.prisma.user.findFirst({
      where: {
        id,
        role: 'CUSTOMER',
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        createdAt: true,
        updatedAt: true,

        orders: {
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
        },

        customOrders: {
          include: {
            images: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
        },

        _count: {
          select: {
            orders: true,
            customOrders: true,
          },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found.');
    }

    return customer;
  }
}
