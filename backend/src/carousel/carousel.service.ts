import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../products/cloudinary.service';
import { isValidContentImage } from '../content-validation';
import {
  CarouselImageFieldsDto,
  CreateCarouselImageDto,
  UpdateCarouselImageDto,
} from './dto/carousel-image.dto';
import { isAllowedMediaUrl } from '../media/media-url';

@Injectable()
export class CarouselService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  // ==========================================
  // GET ACTIVE CAROUSEL IMAGES
  // PUBLIC
  // GET /carousel
  // ==========================================

  async getActiveImages() {
    return this.prisma.carouselImage.findMany({
      where: {
        isActive: true,
      },
      orderBy: {
        sortOrder: 'asc',
      },
    });
  }

  // ==========================================
  // GET ALL CAROUSEL IMAGES
  // ADMIN
  // GET /carousel/admin
  // ==========================================

  async getAllImages() {
    return this.prisma.carouselImage.findMany({
      orderBy: {
        sortOrder: 'asc',
      },
    });
  }

  // ==========================================
  // UPLOAD CAROUSEL IMAGE
  // ADMIN
  // POST /carousel/upload
  //
  // Uploads image to Cloudinary
  // Then saves Cloudinary URL in PostgreSQL
  // ==========================================

  async uploadImage(
    file: { buffer: Buffer; mimetype: string },
    data: CarouselImageFieldsDto,
  ) {
    if (!isValidContentImage(file)) {
      throw new BadRequestException(
        'Upload a valid JPG, PNG or WEBP image no larger than 5 MB.',
      );
    }

    const uploaded = await this.cloudinaryService.uploadCarouselImage(file);

    if (!isAllowedMediaUrl(uploaded.secure_url)) {
      throw new BadRequestException('Cloudinary did not return an image URL.');
    }

    return this.prisma.carouselImage.create({
      data: {
        url: uploaded.secure_url,
        altText: data.altText?.trim() || null,
        sortOrder: data.sortOrder ?? 0,
        isActive: data.isActive ?? true,
      },
    });
  }

  // ==========================================
  // CREATE CAROUSEL IMAGE
  // ADMIN
  // POST /carousel
  //
  // Kept for existing URL-based records
  // ==========================================

  async createImage(data: CreateCarouselImageDto) {
    if (!isAllowedMediaUrl(data.url)) {
      throw new BadRequestException('Image URL is required.');
    }

    return this.prisma.carouselImage.create({
      data: {
        url: data.url.trim(),
        altText: data.altText?.trim() || null,
        sortOrder: data.sortOrder ?? 0,
        isActive: data.isActive ?? true,
      },
    });
  }

  // ==========================================
  // UPDATE CAROUSEL IMAGE
  // ADMIN
  // PATCH /carousel/:id
  // ==========================================

  async updateImage(id: number, data: UpdateCarouselImageDto) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid carousel image ID.');
    }

    if (data.url !== undefined && !isAllowedMediaUrl(data.url)) {
      throw new BadRequestException('Image URL must use HTTPS.');
    }

    const existing = await this.prisma.carouselImage.findUnique({
      where: {
        id,
      },
    });

    if (!existing) {
      throw new NotFoundException('Carousel image not found.');
    }

    return this.prisma.carouselImage.update({
      where: {
        id,
      },
      data: {
        ...(data.url !== undefined && {
          url: data.url.trim(),
        }),

        ...(data.altText !== undefined && {
          altText: data.altText.trim() || null,
        }),

        ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),

        ...(data.isActive !== undefined && {
          isActive: data.isActive,
        }),
      },
    });
  }

  // ==========================================
  // DELETE CAROUSEL IMAGE
  // ADMIN
  // DELETE /carousel/:id
  // ==========================================

  async deleteImage(id: number) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid carousel image ID.');
    }

    const existing = await this.prisma.carouselImage.findUnique({
      where: {
        id,
      },
    });

    if (!existing) {
      throw new NotFoundException('Carousel image not found.');
    }

    await this.prisma.carouselImage.delete({
      where: {
        id,
      },
    });

    return {
      success: true,
      message: 'Carousel image deleted successfully.',
    };
  }
}
