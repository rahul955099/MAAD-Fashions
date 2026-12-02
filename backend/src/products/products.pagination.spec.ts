import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from './cloudinary.service';
import { ProductsService } from './products.service';

// Typed access to the first Prisma query a mock received.
function firstQuery(mock: jest.Mock): Record<string, unknown> {
  const calls = mock.mock.calls as unknown[][];
  return calls[0][0] as Record<string, unknown>;
}

describe('ProductsService list pagination', () => {
  let service: ProductsService;
  const prisma = {
    product: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.product.findMany.mockResolvedValue([{ id: 1 }, { id: 2 }]);
    prisma.product.count.mockResolvedValue(42);

    const moduleRef = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: {} },
      ],
    }).compile();

    service = moduleRef.get(ProductsService);
  });

  it('returns the original array and query when no pagination is requested', async () => {
    const result = await service.findAll();

    expect(result).toEqual([{ id: 1 }, { id: 2 }]);
    expect(prisma.product.count).not.toHaveBeenCalled();

    const query = firstQuery(prisma.product.findMany);
    expect(query.where).toEqual({ isActive: true });
    expect(query.orderBy).toEqual({ createdAt: 'desc' });
    expect(query).not.toHaveProperty('skip');
    expect(query).not.toHaveProperty('take');
  });

  it('keeps the admin listing unfiltered in legacy mode', async () => {
    await service.findAll(true);

    expect(firstQuery(prisma.product.findMany).where).toBeUndefined();
  });

  it('uses default page and limit when only page is supplied', async () => {
    const result = await service.findAll(false, { page: '1' });

    expect(result).toEqual({
      items: [{ id: 1 }, { id: 2 }],
      page: 1,
      limit: 20,
      total: 42,
      totalPages: 3,
    });

    const query = firstQuery(prisma.product.findMany);
    expect(query.skip).toBe(0);
    expect(query.take).toBe(20);
    expect(query.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
  });

  it('paginates at the database level with custom page and limit', async () => {
    await service.findAll(false, { page: '3', limit: '10' });

    const query = firstQuery(prisma.product.findMany);
    expect(query.skip).toBe(20);
    expect(query.take).toBe(10);
    expect(prisma.product.count).toHaveBeenCalledWith({
      where: { isActive: true },
    });
  });

  it('combines search and category filters with pagination and counts with the same filter', async () => {
    await service.findAll(false, {
      page: '1',
      limit: '5',
      search: ' silk ',
      category: 'sarees',
    });

    const where = firstQuery(prisma.product.findMany).where;
    expect(where).toEqual({
      AND: [
        { isActive: true },
        { category: 'Sarees' },
        {
          OR: [
            { name: { contains: 'silk', mode: 'insensitive' } },
            { description: { contains: 'silk', mode: 'insensitive' } },
            { subCategory: { contains: 'silk', mode: 'insensitive' } },
          ],
        },
      ],
    });
    expect(prisma.product.count).toHaveBeenCalledWith({ where });
  });

  it('never exposes inactive products publicly, even when searching', async () => {
    await service.findAll(false, { search: 'dress' });

    const where = firstQuery(prisma.product.findMany).where;
    expect(where).toEqual({
      AND: expect.arrayContaining([{ isActive: true }]) as unknown,
    });
  });

  it('returns an empty page beyond the last page', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    prisma.product.count.mockResolvedValue(3);

    await expect(
      service.findAll(false, { page: '9', limit: '10' }),
    ).resolves.toEqual({
      items: [],
      page: 9,
      limit: 10,
      total: 3,
      totalPages: 1,
    });
  });

  it.each([
    [{ page: '0' }],
    [{ limit: '500' }],
    [{ page: 'two' }],
    [{ category: 'Shoes' }],
  ])('rejects invalid query %p before querying the database', async (query) => {
    await expect(service.findAll(false, query)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.product.findMany).not.toHaveBeenCalled();
    expect(prisma.product.count).not.toHaveBeenCalled();
  });
});
