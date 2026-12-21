import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateStandaloneVideoDto } from './create-standalone-video.dto';
import { ProductInputDto, UpdateProductDto } from './product-input.dto';

describe('product DTOs', () => {
  it('accepts a valid normalized product payload', async () => {
    const dto = plainToInstance(ProductInputDto, {
      name: ' Silk Dress ',
      description: ' Hand-finished ',
      price: 1299.5,
      category: ' Dresses ',
      stock: 4,
      images: [
        {
          url: ' https://res.cloudinary.com/example/image/upload/dress.jpg ',
          publicId: 'dress',
        },
      ],
      status: 'Active',
    });

    expect(dto.name).toBe('Silk Dress');
    expect(dto.category).toBe('Dresses');
    expect(dto.images?.[0].url).toBe(
      'https://res.cloudinary.com/example/image/upload/dress.jpg',
    );
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects invalid price precision, stock, categories, and non-HTTPS images', async () => {
    const dto = plainToInstance(ProductInputDto, {
      name: 'Dress',
      price: 1.234,
      category: 'Unknown',
      stock: -1,
      images: [{ url: 'http://example.com/image.jpg' }],
    });

    const errors = await validate(dto);
    expect(errors.map(({ property }) => property)).toEqual(
      expect.arrayContaining(['price', 'category', 'stock', 'images']),
    );
  });

  it('accepts offered sizes on create and update (whitelisted)', async () => {
    const options = { whitelist: true, forbidNonWhitelisted: true };
    const base = {
      name: 'Silk Dress',
      price: 1299.5,
      category: 'Dresses',
      sizes: ['S', 'M', 'Free Size', '2-3Y'],
    };
    await expect(
      validate(plainToInstance(ProductInputDto, base), options),
    ).resolves.toHaveLength(0);
    await expect(
      validate(plainToInstance(UpdateProductDto, base), options),
    ).resolves.toHaveLength(0);
  });

  it.each([
    ['not a list', 'S,M'],
    ['an empty size', ['S', '']],
    ['unsupported characters', ['<M>']],
    ['too many sizes', Array.from({ length: 13 }, (_, i) => `S${i}`)],
  ])('rejects sizes that are %s', async (_, sizes) => {
    const errors = await validate(
      plainToInstance(ProductInputDto, {
        name: 'Silk Dress',
        price: 10,
        category: 'Dresses',
        sizes,
      }),
    );
    expect(errors.map(({ property }) => property)).toContain('sizes');
  });

  it('update DTO rejects any stock value but accepts other fields', async () => {
    const base = {
      name: 'Silk Dress',
      price: 1299.5,
      category: 'Dresses',
      description: 'Updated description',
      status: 'Draft',
    };
    const options = { whitelist: true, forbidNonWhitelisted: true };
    await expect(
      validate(plainToInstance(UpdateProductDto, base), options),
    ).resolves.toHaveLength(0);
    for (const stock of [0, 7, -1, null, '5']) {
      const errors = await validate(
        plainToInstance(UpdateProductDto, { ...base, stock }),
        options,
      );
      expect(errors.map(({ property }) => property)).toEqual(['stock']);
      expect(JSON.stringify(errors[0].constraints)).toContain(
        'Use the inventory stock adjustment',
      );
    }
  });

  it('create DTO still accepts an opening stock', async () => {
    const errors = await validate(
      plainToInstance(ProductInputDto, {
        name: 'Silk Dress',
        price: 10,
        category: 'Dresses',
        stock: 12,
      }),
      { whitelist: true, forbidNonWhitelisted: true },
    );
    expect(errors).toHaveLength(0);
  });

  it('requires secure standalone video URLs', async () => {
    const dto = plainToInstance(CreateStandaloneVideoDto, {
      title: 'Runway video',
      url: 'http://example.com/video.mp4',
    });

    const errors = await validate(dto);
    expect(errors.map(({ property }) => property)).toContain('url');
  });
});
