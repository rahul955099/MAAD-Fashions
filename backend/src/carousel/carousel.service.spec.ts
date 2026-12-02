import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../products/cloudinary.service';
import { CarouselService } from './carousel.service';
import { CreateCarouselImageDto } from './dto/carousel-image.dto';

describe('CarouselService', () => {
  let service: CarouselService;
  const prisma = {
    carouselImage: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const cloudinary = {
    uploadCarouselImage: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.carouselImage.create.mockResolvedValue({ id: 1 });
    prisma.carouselImage.findMany.mockResolvedValue([]);
    cloudinary.uploadCarouselImage.mockResolvedValue({
      secure_url: 'https://res.cloudinary.com/example/image/upload/slide.png',
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarouselService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: cloudinary },
      ],
    }).compile();

    service = module.get<CarouselService>(CarouselService);
  });

  it('returns only active carousel images in display order', async () => {
    await service.getActiveImages();

    expect(prisma.carouselImage.findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
  });

  it('rejects insecure image URLs before persistence', async () => {
    const data: CreateCarouselImageDto = {
      url: 'http://example.com/image.jpg',
    };

    await expect(service.createImage(data)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.carouselImage.create).not.toHaveBeenCalled();
  });

  it('rejects invalid image bytes before calling Cloudinary', async () => {
    await expect(
      service.uploadImage(
        {
          buffer: Buffer.from('not an image'),
          mimetype: 'image/png',
        },
        {},
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(cloudinary.uploadCarouselImage).not.toHaveBeenCalled();
  });

  it('uploads valid image data through a mocked provider and stores its HTTPS URL', async () => {
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('mock-image-data'),
    ]);

    await service.uploadImage(
      { buffer: png, mimetype: 'image/png' },
      { altText: 'Collection', sortOrder: 2, isActive: false },
    );

    expect(cloudinary.uploadCarouselImage).toHaveBeenCalledTimes(1);
    expect(prisma.carouselImage.create).toHaveBeenCalledWith({
      data: {
        url: 'https://res.cloudinary.com/example/image/upload/slide.png',
        altText: 'Collection',
        sortOrder: 2,
        isActive: false,
      },
    });
  });
});
