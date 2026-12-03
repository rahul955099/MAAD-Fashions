import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { CustomersService } from './customers.service';

// Typed access to the first Prisma query a mock received.
function firstQuery(mock: jest.Mock): Record<string, unknown> {
  const calls = mock.mock.calls as unknown[][];
  return calls[0][0] as Record<string, unknown>;
}

describe('CustomersService list pagination', () => {
  let service: CustomersService;
  const prisma = {
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.user.findMany.mockResolvedValue([{ id: 3 }]);
    prisma.user.count.mockResolvedValue(1);

    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(CustomersService);
  });

  it('returns the original array and query when no pagination is requested', async () => {
    await expect(service.getAllCustomers()).resolves.toEqual([{ id: 3 }]);

    const query = firstQuery(prisma.user.findMany);
    expect(query.where).toEqual({ role: 'CUSTOMER' });
    expect(query.orderBy).toEqual({ createdAt: 'desc' });
    expect(query).not.toHaveProperty('take');
    expect(prisma.user.count).not.toHaveBeenCalled();
  });

  it('paginates with totals and never selects password hashes', async () => {
    prisma.user.count.mockResolvedValue(21);

    await expect(
      service.getAllCustomers({ page: '2', limit: '10' }),
    ).resolves.toEqual({
      items: [{ id: 3 }],
      page: 2,
      limit: 10,
      total: 21,
      totalPages: 3,
    });

    const query = firstQuery(prisma.user.findMany);
    expect(query.skip).toBe(10);
    expect(query.take).toBe(10);
    expect(query.select).not.toHaveProperty('passwordHash');
    expect(query.select).not.toHaveProperty('resetPasswordToken');
  });

  it('keeps the CUSTOMER role restriction when searching', async () => {
    await service.getAllCustomers({ page: '1', search: 'admin@' });

    const where = firstQuery(prisma.user.findMany).where;
    expect(where).toEqual({
      role: 'CUSTOMER',
      OR: [
        { name: { contains: 'admin@', mode: 'insensitive' } },
        { email: { contains: 'admin@', mode: 'insensitive' } },
        { phone: { contains: 'admin@' } },
      ],
    });
    expect(prisma.user.count).toHaveBeenCalledWith({ where });
  });

  it('returns an empty page', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.count.mockResolvedValue(0);

    await expect(service.getAllCustomers({ limit: '5' })).resolves.toEqual({
      items: [],
      page: 1,
      limit: 5,
      total: 0,
      totalPages: 0,
    });
  });

  it('rejects invalid pagination before querying the database', async () => {
    await expect(service.getAllCustomers({ page: '0' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});
