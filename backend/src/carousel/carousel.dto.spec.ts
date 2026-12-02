import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import {
  CarouselImageFieldsDto,
  CreateCarouselImageDto,
  UpdateCarouselImageDto,
} from './dto/carousel-image.dto';

describe('Carousel image DTOs', () => {
  it('transforms multipart fields and validates HTTPS image URLs', async () => {
    const create = plainToInstance(CreateCarouselImageDto, {
      url: ' https://cdn.example.com/image.webp ',
      altText: '  Home collection  ',
      sortOrder: '3',
      isActive: 'false',
    });
    const upload = plainToInstance(CarouselImageFieldsDto, {
      sortOrder: '4',
      isActive: 'true',
    });

    expect(await validate(create)).toHaveLength(0);
    expect(create.url).toBe('https://cdn.example.com/image.webp');
    expect(create.altText).toBe('Home collection');
    expect(create.sortOrder).toBe(3);
    expect(create.isActive).toBe(false);
    expect(await validate(upload)).toHaveLength(0);
    expect(upload.isActive).toBe(true);
  });

  it('rejects non-HTTPS URLs and malformed update fields', async () => {
    const update = plainToInstance(UpdateCarouselImageDto, {
      url: 'http://example.com/image.jpg',
      sortOrder: '-1',
      isActive: 'sometimes',
    });

    const errors = await validate(update);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['url', 'sortOrder', 'isActive']),
    );
  });
});
