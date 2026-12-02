import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import {
  CreateLargeCollectionImageDto,
  UpdateLargeCollectionImageDto,
  UploadLargeCollectionImageDto,
} from './dto/large-collection-image.dto';

describe('Large collection image DTOs', () => {
  it('accepts a safe internal link and transforms form-data fields', async () => {
    const dto = plainToInstance(UploadLargeCollectionImageDto, {
      title: '  Summer collection  ',
      link: '/dresses',
      sortOrder: '6',
      isActive: 'false',
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.title).toBe('Summer collection');
    expect(dto.link).toBe('/dresses');
    expect(dto.sortOrder).toBe(6);
    expect(dto.isActive).toBe(false);
  });

  it('rejects unsafe links and non-HTTPS image URLs', async () => {
    const create = plainToInstance(CreateLargeCollectionImageDto, {
      url: 'http://example.com/image.png',
      title: 'Collection',
      link: '//attacker.example',
    });
    const update = plainToInstance(UpdateLargeCollectionImageDto, {
      url: 'javascript:alert(1)',
    });

    expect((await validate(create)).map((error) => error.property)).toEqual(
      expect.arrayContaining(['url', 'link']),
    );
    expect((await validate(update)).map((error) => error.property)).toContain(
      'url',
    );
  });
});
