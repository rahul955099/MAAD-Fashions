import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';

import { PrismaService } from '../prisma/prisma.service';
import { CustomOrderStatus } from '../generated/prisma/enums';
import { CreateCustomOrderDto } from './dto/create-custom-order.dto';

@Injectable()
export class CustomOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  // =====================================================
  // CUSTOMER - GET MY CUSTOM ORDERS
  // =====================================================
  async getMyCustomOrders(userId: number) {
    return this.prisma.customOrder.findMany({
      where: {
        userId,
      },
      include: {
        images: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // =====================================================
  // CUSTOMER - CREATE CUSTOM ORDER
  // =====================================================
  async createCustomOrder(userId: number, data: CreateCustomOrderDto) {
    if (
      !data ||
      !Number.isSafeInteger(userId) ||
      userId < 1 ||
      (!data.dressType?.trim() && !data.description?.trim())
    ) {
      throw new BadRequestException('Please provide valid dress details.');
    }

    const user = await this.prisma.user.findUnique({
      where: {
        id: userId,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    const orderNumber = `CUSTOM-${randomUUID()
      .replace(/-/g, '')
      .slice(0, 12)
      .toUpperCase()}`;

    return this.prisma.customOrder.create({
      data: {
        orderNumber,
        userId,

        description: data.description || null,
        dressType: data.dressType || null,
        fabric: data.fabric || null,
        color: data.color || null,
        size: data.size || null,
        budget: data.budget,
        measurements: data.measurements,
        status: CustomOrderStatus.PENDING,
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

        images: true,
      },
    });
  }

  // =====================================================
  // ADMIN - GET ALL CUSTOM ORDERS
  // =====================================================
  async getAllCustomOrders() {
    return this.prisma.customOrder.findMany({
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
          },
        },

        images: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // =====================================================
  // ADMIN - GET SINGLE CUSTOM ORDER
  // =====================================================
  async getCustomOrder(id: number) {
    const customOrder = await this.prisma.customOrder.findUnique({
      where: {
        id,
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

        images: true,
      },
    });

    if (!customOrder) {
      throw new NotFoundException('Custom order not found.');
    }

    return customOrder;
  }

  // =====================================================
  // ADMIN - UPDATE CUSTOM ORDER STATUS
  // =====================================================
  async updateCustomOrderStatus(
    id: number,
    status: CustomOrderStatus,
    actor: { actorId?: number; ipAddress?: string } = {},
  ) {
    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      !Object.values(CustomOrderStatus).includes(status)
    ) {
      throw new BadRequestException('Invalid custom order status.');
    }

    return this.prisma.$transaction(async (transaction) => {
      const existingOrder = await transaction.customOrder.findUnique({
        where: {
          id,
        },
      });

      if (!existingOrder) {
        throw new NotFoundException('Custom order not found.');
      }

      const updated = await transaction.customOrder.update({
        where: {
          id,
        },

        data: {
          status,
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

          images: true,
        },
      });

      // Staff status changes are audited like order status changes, in the
      // same transaction so a change is never left unrecorded.
      if (actor.actorId !== undefined && existingOrder.status !== status) {
        await transaction.adminActivityLog.create({
          data: {
            actorId: actor.actorId,
            action: 'CUSTOM_ORDER_STATUS_UPDATED',
            targetType: 'CustomOrder',
            targetId: String(existingOrder.id),
            details: { from: existingOrder.status, to: status },
            ipAddress: actor.ipAddress?.slice(0, 64) ?? null,
          },
        });
      }

      return updated;
    });
  }
}
