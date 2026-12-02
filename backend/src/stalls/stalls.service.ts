import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CreateStallDto } from './dto/create-stall.dto';
import { UpdateStallDto } from './dto/update-stall.dto';

@Injectable()
export class StallsService {
  constructor(private readonly prisma: PrismaService) {}

  // Get the currently active stall for the Home page
  async getActiveStall() {
    return this.prisma.stall.findFirst({
      where: {
        isActive: true,
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });
  }

  // Admin: get all stalls
  async getAllStalls() {
    return this.prisma.stall.findMany({
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // Admin: create a stall
  async createStall(data: CreateStallDto) {
    if (
      !data ||
      !data.date?.trim() ||
      !data.fullDate?.trim() ||
      !data.time?.trim() ||
      !data.location?.trim() ||
      (data.isActive !== undefined && typeof data.isActive !== 'boolean')
    ) {
      throw new BadRequestException(
        'Date, full date, time and location are required.',
      );
    }

    const stallData = {
      date: data.date.trim(),
      fullDate: data.fullDate.trim(),
      time: data.time.trim(),
      location: data.location.trim(),
      isActive: data.isActive ?? true,
    };

    if (data.isActive === false) {
      return this.prisma.stall.create({ data: stallData });
    }

    return this.prisma.$transaction(async (transaction) => {
      await transaction.stall.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });

      return transaction.stall.create({ data: stallData });
    });
  }

  // Admin: update a stall
  async updateStall(id: number, data: UpdateStallDto) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid stall ID.');
    }

    if (
      !data ||
      (data.isActive !== undefined && typeof data.isActive !== 'boolean') ||
      [data.date, data.fullDate, data.time, data.location].some(
        (value) => value !== undefined && !value.trim(),
      )
    ) {
      throw new BadRequestException('Invalid stall details.');
    }

    const existingStall = await this.prisma.stall.findUnique({
      where: { id },
    });

    if (!existingStall) {
      throw new NotFoundException('Stall not found.');
    }

    const stallData = {
      ...(data.date !== undefined && { date: data.date.trim() }),
      ...(data.fullDate !== undefined && { fullDate: data.fullDate.trim() }),
      ...(data.time !== undefined && { time: data.time.trim() }),
      ...(data.location !== undefined && { location: data.location.trim() }),
      ...(data.isActive !== undefined && { isActive: data.isActive }),
    };

    if (data.isActive === true) {
      return this.prisma.$transaction(async (transaction) => {
        await transaction.stall.updateMany({
          where: {
            isActive: true,
            id: { not: id },
          },
          data: { isActive: false },
        });

        return transaction.stall.update({
          where: { id },
          data: stallData,
        });
      });
    }

    return this.prisma.stall.update({
      where: { id },
      data: stallData,
    });
  }

  // Admin: delete a stall
  async deleteStall(id: number) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid stall ID.');
    }

    const existingStall = await this.prisma.stall.findUnique({
      where: { id },
    });

    if (!existingStall) {
      throw new NotFoundException('Stall not found.');
    }

    await this.prisma.stall.delete({
      where: { id },
    });

    return {
      success: true,
      message: 'Stall deleted successfully.',
    };
  }
}
