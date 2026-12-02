import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../products/cloudinary.service';
import { LargeCollectionService } from './large-collection.service';

describe('LargeCollectionService', () => {
  let service: LargeCollectionService;
  const prisma = {
    largeCollectionImage: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const cloudinary = {
    uploadLargeCollectionImage: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.largeCollectionImage.create.mockResolvedValue({ id: 1 });
    prisma.largeCollectionImage.findMany.mockResolvedValue([]);
    cloudinary.uploadLargeCollectionImage.mockResolvedValue({
      secure_url:
        'https://res.cloudinary.com/example/image/upload/collection.png',
      public_id: 'collection-image',
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LargeCollectionService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: cloudinary },
      ],
    }).compile();

    service = module.get<LargeCollectionService>(LargeCollectionService);
  });

  it('returns only active collection images in display order', async () => {
    await service.getActiveImages();

    expect(prisma.largeCollectionImage.findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
  });

  it('accepts same-site links and rejects unsafe external links', async () => {
    await service.createImage({
      url: 'https://cdn.example.com/collection.png',
      title: 'Collection',
      link: '/dresses',
    });

    expect(prisma.largeCollectionImage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ link: '/dresses' }),
      }),
    );

    await expect(
      service.createImage({
        url: 'https://cdn.example.com/collection.png',
        title: 'Collection',
        link: '//attacker.example',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects insecure image URLs before persistence', async () => {
    await expect(
      service.createImage({
        url: 'http://example.com/collection.png',
        title: 'Collection',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.largeCollectionImage.create).not.toHaveBeenCalled();
  });

  it('rejects invalid image bytes before calling Cloudinary', async () => {
    await expect(
      service.uploadImage(
        {
          buffer: Buffer.from('not an image'),
          mimetype: 'image/png',
        },
        { title: 'Collection' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(cloudinary.uploadLargeCollectionImage).not.toHaveBeenCalled();
  });
});
