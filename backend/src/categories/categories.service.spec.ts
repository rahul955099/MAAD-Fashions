import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateCategoryDto } from './categories.dto';
import { CategoriesService } from './categories.service';

/** expect.objectContaining with a typed result (keeps lint type-safe). */
const partial = <T extends object>(value: T): T =>
  expect.objectContaining(value) as T;

const sarees = {
  id: 2,
  name: 'Sarees',
  slug: 'sarees',
  displayName: 'Sarees',
  teluguName: 'చీరలు',
  description: null,
  imageUrl: null,
  imagePublicId: null,
  displayOrder: 2,
  isActive: true,
};

function prismaMock(overrides: Record<string, unknown> = {}) {
  const tx = {
    category: {
      findUnique: jest.fn().mockResolvedValue(sarees),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
    },
    adminActivityLog: { create: jest.fn().mockResolvedValue({}) },
  };
  return {
    tx,
    category: {
      findMany: jest.fn().mockResolvedValue([sarees]),
      findUnique: jest.fn().mockResolvedValue(sarees),
    },
    product: {
      groupBy: jest.fn().mockResolvedValue([
        { category: 'Sarees', isActive: true, _count: { _all: 3 } },
        { category: 'Sarees', isActive: false, _count: { _all: 1 } },
      ]),
    },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) =>
      Promise.resolve(fn(tx)),
    ),
    ...overrides,
  };
}

describe('UpdateCategoryDto', () => {
  async function errors(body: object) {
    return validate(plainToInstance(UpdateCategoryDto, body), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
  }

  it('accepts Telugu names and clears optional fields with null', async () => {
    expect(
      await errors({ teluguName: 'పిల్లల దుస్తులు', description: null }),
    ).toHaveLength(0);
    expect(await errors({ teluguName: '' })).toHaveLength(0); // '' -> null (cleared)
  });

  it('rejects English text as the Telugu name, unsafe image URLs and fixed fields', async () => {
    expect(await errors({ teluguName: 'Sarees' })).not.toHaveLength(0);
    expect(
      await errors({ imageUrl: 'http://evil.example/x.png' }),
    ).not.toHaveLength(0);
    expect(await errors({ displayOrder: -1 })).not.toHaveLength(0);
    expect(await errors({ name: 'Shoes' })).not.toHaveLength(0);
    expect(await errors({ slug: 'shoes' })).not.toHaveLength(0);
    expect(await errors({ displayName: '   ' })).not.toHaveLength(0);
    // NOT NULL columns: null must be a 400, never reach the database.
    expect(await errors({ isActive: null })).not.toHaveLength(0);
    expect(await errors({ displayName: null })).not.toHaveLength(0);
    expect(await errors({ displayOrder: null })).not.toHaveLength(0);
  });
});

type UpdateArgs = { data: Record<string, unknown> };
const firstUpdate = (prisma: ReturnType<typeof prismaMock>) =>
  (prisma.tx.category.update.mock.calls[0] as [UpdateArgs])[0];

describe('CategoriesService', () => {
  it('lists categories with live product counts', async () => {
    const prisma = prismaMock();
    const page = await new CategoriesService(prisma as never).list({});
    expect(page.items[0]).toMatchObject({
      name: 'Sarees',
      productCount: 4,
      activeProductCount: 3,
    });
    await expect(
      new CategoriesService(prisma as never).list({ status: 'archived' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('updates only the sent fields and records what changed', async () => {
    const prisma = prismaMock();
    await new CategoriesService(prisma as never).update(
      5,
      2,
      { description: 'Handloom and silk sarees', isActive: false },
      '198.51.100.7',
    );
    expect(prisma.tx.category.update).toHaveBeenCalledWith({
      where: { id: 2 },
      data: { description: 'Handloom and silk sarees', isActive: false },
    });
    // The Telugu name was not sent, so it is untouched.
    expect(firstUpdate(prisma).data).not.toHaveProperty('teluguName');
    expect(prisma.tx.adminActivityLog.create).toHaveBeenCalledWith({
      data: partial({
        actorId: 5,
        action: 'CATEGORY_DEACTIVATED',
        targetType: 'Category',
        targetId: '2',
        details: {
          category: 'Sarees',
          changes: {
            description: { from: null, to: 'Handloom and silk sarees' },
            isActive: { from: true, to: false },
          },
        },
      }),
    });
  });

  it('writes nothing when the values are unchanged', async () => {
    const prisma = prismaMock();
    await new CategoriesService(prisma as never).update(5, 2, {
      displayOrder: 2,
    });
    expect(prisma.tx.category.update).not.toHaveBeenCalled();
    expect(prisma.tx.adminActivityLog.create).not.toHaveBeenCalled();
  });

  it('prevents duplicate display names and unknown categories', async () => {
    const prisma = prismaMock();
    prisma.tx.category.findFirst.mockResolvedValue({ id: 1 });
    await expect(
      new CategoriesService(prisma as never).update(5, 2, {
        displayName: 'dresses',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    const missing = prismaMock();
    missing.tx.category.findUnique.mockResolvedValue(null);
    await expect(
      new CategoriesService(missing as never).update(5, 99, { isActive: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      new CategoriesService(missing as never).update(5, 2, {}),
    ).rejects.toThrow('Nothing to update');
  });

  it('clears the stored public id when the image is removed', async () => {
    const prisma = prismaMock();
    prisma.tx.category.findUnique.mockResolvedValue({
      ...sarees,
      imageUrl: 'https://res.cloudinary.com/x.png',
      imagePublicId: 'x',
    });
    await new CategoriesService(prisma as never).update(5, 2, {
      imageUrl: null,
    });
    expect(firstUpdate(prisma).data).toEqual({
      imageUrl: null,
      imagePublicId: null,
    });
  });
});
