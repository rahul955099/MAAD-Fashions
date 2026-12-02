import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { CreateStallDto } from './dto/create-stall.dto';
import { StallsService } from './stalls.service';

describe('StallsService', () => {
  let service: StallsService;
  const prisma: {
    $transaction: jest.Mock;
    stall: {
      create: jest.Mock;
      delete: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
  } = {
    $transaction: jest.fn(),
    stall: {
      create: jest.fn(),
      delete: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.stall.create.mockResolvedValue({ id: 2 });
    prisma.stall.delete.mockResolvedValue({ id: 2 });
    prisma.stall.findFirst.mockResolvedValue(null);
    prisma.stall.findMany.mockResolvedValue([]);
    prisma.stall.findUnique.mockResolvedValue({ id: 2 });
    prisma.stall.update.mockResolvedValue({ id: 2 });
    prisma.stall.updateMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementation(
      async (callback: (transaction: typeof prisma) => Promise<unknown>) =>
        callback(prisma),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [StallsService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<StallsService>(StallsService);
  });

  const validStall = (): CreateStallDto => ({
    date: '2026-12-01',
    fullDate: 'December 1, 2026',
    time: '10:00 AM',
    location: 'City Hall',
  });

  it('returns the active stall using the existing latest-update ordering', async () => {
    await service.getActiveStall();

    expect(prisma.stall.findFirst).toHaveBeenCalledWith({
      where: { isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
  });

  it('deactivates current stalls and creates an active stall atomically', async () => {
    await service.createStall({ ...validStall(), location: ' City Hall ' });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.stall.updateMany).toHaveBeenCalledWith({
      where: { isActive: true },
      data: { isActive: false },
    });
    expect(prisma.stall.create).toHaveBeenCalledWith({
      data: {
        ...validStall(),
        location: 'City Hall',
        isActive: true,
      },
    });
  });

  it('rejects empty stall details before writing', async () => {
    await expect(
      service.createStall({ ...validStall(), location: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.stall.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('activates an existing stall and deactivates others in one transaction', async () => {
    await service.updateStall(2, { isActive: true });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.stall.updateMany).toHaveBeenCalledWith({
      where: { isActive: true, id: { not: 2 } },
      data: { isActive: false },
    });
    expect(prisma.stall.update).toHaveBeenCalledWith({
      where: { id: 2 },
      data: { isActive: true },
    });
  });

  it('rejects invalid IDs before database access', async () => {
    await expect(service.deleteStall(0)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(prisma.stall.findUnique).not.toHaveBeenCalled();
  });
});
