import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import {
  CreateAddressDto,
  MAX_ADDRESSES,
  UpdateAddressDto,
} from './addresses.dto';

const SELECT = {
  id: true,
  label: true,
  fullName: true,
  phone: true,
  address: true,
  city: true,
  state: true,
  postalCode: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
};

/**
 * Saved delivery addresses. Every query includes the signed-in user's id,
 * so another customer's address answers 404 (its existence is not revealed).
 * At most one address is the default; changes run in one transaction.
 */
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: number) {
    return this.prisma.customerAddress.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      select: SELECT,
    });
  }

  async create(userId: number, dto: CreateAddressDto) {
    return this.prisma.$transaction(async (tx) => {
      // Serialise this customer's address changes (count + default flag).
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const count = await tx.customerAddress.count({ where: { userId } });
      if (count >= MAX_ADDRESSES) {
        throw new BadRequestException(
          `You can save up to ${MAX_ADDRESSES} addresses.`,
        );
      }
      const makeDefault = count === 0 || dto.isDefault === true;
      if (makeDefault) {
        await tx.customerAddress.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.customerAddress.create({
        data: {
          userId,
          label: dto.label ?? null,
          fullName: dto.fullName,
          phone: dto.phone,
          address: dto.address,
          city: dto.city,
          state: dto.state,
          postalCode: dto.postalCode,
          isDefault: makeDefault,
        },
        select: SELECT,
      });
    });
  }

  async update(userId: number, id: number, dto: UpdateAddressDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const existing = await tx.customerAddress.findFirst({
        where: { id, userId },
        select: { id: true, isDefault: true },
      });
      if (!existing) throw new NotFoundException('Address not found');

      if (dto.isDefault === false && existing.isDefault) {
        throw new BadRequestException(
          'Choose another address as default instead.',
        );
      }
      if (dto.isDefault === true && !existing.isDefault) {
        await tx.customerAddress.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const data: Record<string, unknown> = {};
      for (const key of [
        'label',
        'fullName',
        'phone',
        'address',
        'city',
        'state',
        'postalCode',
        'isDefault',
      ] as const) {
        if (dto[key] !== undefined) data[key] = dto[key];
      }
      if (Object.keys(data).length === 0) {
        throw new BadRequestException('Nothing to update.');
      }

      return tx.customerAddress.update({
        where: { id },
        data,
        select: SELECT,
      });
    });
  }

  async remove(userId: number, id: number) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const existing = await tx.customerAddress.findFirst({
        where: { id, userId },
        select: { id: true, isDefault: true },
      });
      if (!existing) throw new NotFoundException('Address not found');

      await tx.customerAddress.delete({ where: { id } });
      if (existing.isDefault) {
        const next = await tx.customerAddress.findFirst({
          where: { userId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { id: true },
        });
        if (next) {
          await tx.customerAddress.update({
            where: { id: next.id },
            data: { isDefault: true },
          });
        }
      }
    });
    return { success: true };
  }
}
