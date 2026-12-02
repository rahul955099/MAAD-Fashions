import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';

import {
  StyleStoryMediaType,
  StyleStoryStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../products/cloudinary.service';
import { CreateStyleStoryDto } from './dto/create-style-story.dto';
import { UpdateStyleStoryStatusDto } from './dto/update-style-story-status.dto';
import { StyleStoriesService } from './style-stories.service';

describe('StyleStoriesService', () => {
  let service: StyleStoriesService;
  const prisma = {
    styleStory: {
      create: jest.fn(),
      delete: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    orderItem: {
      findFirst: jest.fn(),
    },
  };
  const cloudinary = {
    uploadImage: jest.fn(),
    uploadVideo: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.styleStory.create.mockResolvedValue({ id: 3 });
    prisma.styleStory.delete.mockResolvedValue({ id: 3 });
    prisma.styleStory.findFirst.mockResolvedValue(null);
    prisma.styleStory.findMany.mockResolvedValue([]);
    prisma.styleStory.findUnique.mockResolvedValue({ id: 3 });
    prisma.styleStory.update.mockResolvedValue({ id: 3 });
    prisma.orderItem.findFirst.mockResolvedValue({ id: 4 });
    cloudinary.uploadImage.mockResolvedValue({
      secure_url: 'https://res.cloudinary.com/example/image/upload/story.png',
      public_id: 'story-image',
    });
    cloudinary.uploadVideo.mockResolvedValue({
      secure_url: 'https://res.cloudinary.com/example/video/upload/story.mp4',
      public_id: 'story-video',
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StyleStoriesService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: cloudinary },
      ],
    }).compile();

    service = module.get<StyleStoriesService>(StyleStoriesService);
  });

  function storyDto(): CreateStyleStoryDto {
    return plainToInstance(CreateStyleStoryDto, {
      productId: 5,
      rating: 5,
      story: 'Wore this for a family event.',
      occasion: 'Celebration',
      mediaUrl: 'https://res.cloudinary.com/example/image/upload/story.png',
      mediaType: StyleStoryMediaType.IMAGE,
    });
  }

  it('returns only stories owned by the authenticated customer', async () => {
    await service.findMyStories(12);

    expect(prisma.styleStory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 12 } }),
    );
  });

  it('creates a story only for the customer’s delivered purchase', async () => {
    await service.create(12, storyDto());

    expect(prisma.orderItem.findFirst).toHaveBeenCalledWith({
      where: {
        productId: 5,
        order: { is: { userId: 12, status: 'DELIVERED' } },
      },
    });
    expect(prisma.styleStory.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 12,
          productId: 5,
          status: StyleStoryStatus.PENDING,
          featured: false,
        }),
      }),
    );
  });

  it('rejects stories for products not delivered to that customer', async () => {
    prisma.orderItem.findFirst.mockResolvedValue(null);

    await expect(service.create(12, storyDto())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.styleStory.create).not.toHaveBeenCalled();
  });

  it('rejects a second story for the same customer and product', async () => {
    prisma.styleStory.findFirst.mockResolvedValue({ id: 2 });

    await expect(service.create(12, storyDto())).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.styleStory.create).not.toHaveBeenCalled();
  });

  it('updates only validated moderation fields', async () => {
    const dto = plainToInstance(UpdateStyleStoryStatusDto, {
      status: StyleStoryStatus.APPROVED,
      featured: true,
    });

    await service.updateStatus(3, dto);

    expect(prisma.styleStory.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 3 },
        data: { status: StyleStoryStatus.APPROVED, featured: true },
      }),
    );
  });

  it('rejects invalid image bytes before calling Cloudinary', async () => {
    await expect(
      service.uploadImage({
        buffer: Buffer.from('not an image'),
        mimetype: 'image/png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(cloudinary.uploadImage).not.toHaveBeenCalled();
  });

  it('uploads valid image data through a mocked provider', async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('mock-image-data'),
    ]);

    await service.uploadImage({ buffer: png, mimetype: 'image/png' });

    expect(cloudinary.uploadImage).toHaveBeenCalledTimes(1);
  });

  it('rejects video uploads above the configured limit before provider calls', async () => {
    await expect(
      service.uploadVideo({
        buffer: Buffer.alloc(50 * 1024 * 1024 + 1),
        mimetype: 'video/mp4',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(cloudinary.uploadVideo).not.toHaveBeenCalled();
  });
});
