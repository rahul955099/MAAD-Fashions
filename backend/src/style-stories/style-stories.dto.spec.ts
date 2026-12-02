import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { StyleStoryMediaType } from '../generated/prisma/enums';
import { CreateStyleStoryDto } from './dto/create-style-story.dto';
import { UpdateStyleStoryStatusDto } from './dto/update-style-story-status.dto';

describe('Style Story DTOs', () => {
  it('accepts valid story fields and HTTPS media', async () => {
    const dto = plainToInstance(CreateStyleStoryDto, {
      productId: '4',
      rating: '5',
      story: '  Wore this for a celebration. ',
      occasion: '  Celebration ',
      mediaUrl: ' https://cdn.example.com/story.jpg ',
      mediaType: StyleStoryMediaType.IMAGE,
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.productId).toBe(4);
    expect(dto.rating).toBe(5);
    expect(dto.story).toBe('Wore this for a celebration.');
    expect(dto.mediaUrl).toBe('https://cdn.example.com/story.jpg');
  });

  it('rejects invalid ratings, URLs, and media types', async () => {
    const dto = plainToInstance(CreateStyleStoryDto, {
      productId: 0,
      rating: 6,
      story: 'Story',
      mediaUrl: 'http://example.com/story.jpg',
      mediaType: 'DOCUMENT',
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['productId', 'rating', 'mediaUrl', 'mediaType']),
    );
  });

  it('validates moderation status values', async () => {
    const valid = plainToInstance(UpdateStyleStoryStatusDto, {
      status: 'APPROVED',
      featured: false,
    });
    const invalid = plainToInstance(UpdateStyleStoryStatusDto, {
      status: 'PENDING',
      featured: 'false',
    });

    expect(await validate(valid)).toHaveLength(0);
    expect((await validate(invalid)).map((error) => error.property)).toEqual([
      'featured',
    ]);
  });
});
