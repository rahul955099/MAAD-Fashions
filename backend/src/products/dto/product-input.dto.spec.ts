import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateStandaloneVideoDto } from './create-standalone-video.dto';
import { ProductInputDto } from './product-input.dto';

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

  it('requires secure standalone video URLs', async () => {
    const dto = plainToInstance(CreateStandaloneVideoDto, {
      title: 'Runway video',
      url: 'http://example.com/video.mp4',
    });

    const errors = await validate(dto);
    expect(errors.map(({ property }) => property)).toContain('url');
  });
});
