import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../products/cloudinary.service';
import {
  isSafeCollectionLink,
  isValidContentImage,
} from '../content-validation';
import {
  CreateLargeCollectionImageDto,
  UpdateLargeCollectionImageDto,
  UploadLargeCollectionImageDto,
} from './dto/large-collection-image.dto';
import { isAllowedMediaUrl } from '../media/media-url';

@Injectable()
export class LargeCollectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  // PUBLIC

  async getActiveImages() {
    return this.prisma.largeCollectionImage.findMany({
      where: {
        isActive: true,
      },
      orderBy: {
        sortOrder: 'asc',
      },
    });
  }

  // ADMIN

  async getAllImages() {
    return this.prisma.largeCollectionImage.findMany({
      orderBy: {
        sortOrder: 'asc',
      },
    });
  }

  // UPLOAD

  async uploadImage(
    file: { buffer: Buffer; mimetype: string },
    data: UploadLargeCollectionImageDto,
  ) {
    if (!isValidContentImage(file)) {
      throw new BadRequestException(
        'Upload a valid JPG, PNG or WEBP image no larger than 5 MB.',
      );
    }

    if (data.link !== undefined && !isSafeCollectionLink(data.link)) {
      throw new BadRequestException('Large collection link is invalid.');
    }

    const uploaded =
      await this.cloudinaryService.uploadLargeCollectionImage(file);

    if (!isAllowedMediaUrl(uploaded.secure_url)) {
      throw new BadRequestException('Cloudinary did not return an image URL.');
    }

    return this.prisma.largeCollectionImage.create({
      data: {
        url: uploaded.secure_url,
        publicId: uploaded.public_id || null,
        eyebrow: data.eyebrow?.trim() || null,
        title: data.title.trim(),
        subtitle: data.subtitle?.trim() || null,
        altText: data.altText?.trim() || null,
        link: data.link?.trim() || null,
        sortOrder: data.sortOrder ?? 0,
        isActive: data.isActive ?? true,
      },
    });
  }

  // CREATE

  async createImage(data: CreateLargeCollectionImageDto) {
    if (!isAllowedMediaUrl(data.url)) {
      throw new BadRequestException('Image URL must use HTTPS.');
    }

    if (!data.title || !data.title.trim()) {
      throw new BadRequestException('Large collection title is required.');
    }

    if (data.link !== undefined && !isSafeCollectionLink(data.link)) {
      throw new BadRequestException('Large collection link is invalid.');
    }

    return this.prisma.largeCollectionImage.create({
      data: {
        url: data.url.trim(),
        eyebrow: data.eyebrow?.trim() || null,
        title: data.title.trim(),
        subtitle: data.subtitle?.trim() || null,
        altText: data.altText?.trim() || null,
        link: data.link?.trim() || null,
        sortOrder: data.sortOrder ?? 0,
        isActive: data.isActive ?? true,
      },
    });
  }

  // UPDATE

  async updateImage(id: number, data: UpdateLargeCollectionImageDto) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid large collection image ID.');
    }

    if (data.url !== undefined && !isAllowedMediaUrl(data.url)) {
      throw new BadRequestException('Image URL must use HTTPS.');
    }

    if (data.link !== undefined && !isSafeCollectionLink(data.link)) {
      throw new BadRequestException('Large collection link is invalid.');
    }

    const existing = await this.prisma.largeCollectionImage.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Large collection image not found.');
    }

    return this.prisma.largeCollectionImage.update({
      where: { id },
      data: {
        ...(data.url !== undefined && {
          url: data.url.trim(),
        }),

        ...(data.eyebrow !== undefined && {
          eyebrow: data.eyebrow.trim() || null,
        }),

        ...(data.title !== undefined && {
          title: data.title.trim(),
        }),

        ...(data.subtitle !== undefined && {
          subtitle: data.subtitle.trim() || null,
        }),

        ...(data.altText !== undefined && {
          altText: data.altText.trim() || null,
        }),

        ...(data.link !== undefined && {
          link: data.link.trim() || null,
        }),

        ...(data.sortOrder !== undefined && { sortOrder: data.sortOrder }),

        ...(data.isActive !== undefined && {
          isActive: data.isActive,
        }),
      },
    });
  }

  // DELETE

  async deleteImage(id: number) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid large collection image ID.');
    }

    const existing = await this.prisma.largeCollectionImage.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException('Large collection image not found.');
    }

    await this.prisma.largeCollectionImage.delete({
      where: { id },
    });

    return {
      success: true,
      message: 'Large collection image deleted successfully.',
    };
  }
}
