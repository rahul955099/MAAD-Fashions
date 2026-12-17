import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../products/cloudinary.service';
import {
  StyleStoryMediaType,
  StyleStoryStatus,
} from '../generated/prisma/enums';
import { isValidContentImage } from '../content-validation';
import { CreateStyleStoryDto } from './dto/create-style-story.dto';
import { UpdateStyleStoryStatusDto } from './dto/update-style-story-status.dto';
import { isAllowedMediaUrl } from '../media/media-url';
import { hasExpectedVideoSignature } from '../media/video-signature';

const MAX_STYLE_STORY_VIDEO_SIZE = 50 * 1024 * 1024;
const STYLE_STORY_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-msvideo',
]);

@Injectable()
export class StyleStoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  // =========================================================
  // PUBLIC
  // =========================================================

  async findApproved() {
    return this.prisma.styleStory.findMany({
      where: {
        status: 'APPROVED',
      },

      include: {
        product: {
          include: {
            images: true,
          },
        },

        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findFeatured() {
    return this.prisma.styleStory.findMany({
      where: {
        status: 'APPROVED',
        featured: true,
      },

      include: {
        product: {
          include: {
            images: true,
          },
        },

        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findByProduct(productId: number) {
    return this.prisma.styleStory.findMany({
      where: {
        productId,
        status: 'APPROVED',
      },

      include: {
        product: {
          include: {
            images: true,
          },
        },

        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // =========================================================
  // CUSTOMER - MY STORIES
  // =========================================================

  async findMyStories(userId: number) {
    return this.prisma.styleStory.findMany({
      where: {
        userId,
      },

      include: {
        product: {
          include: {
            images: true,
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // =========================================================
  // ADMIN
  // =========================================================

  async findAllForAdmin() {
    return this.prisma.styleStory.findMany({
      include: {
        product: {
          include: {
            images: true,
          },
        },

        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async updateStatus(id: number, dto: UpdateStyleStoryStatusDto) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid Style Story ID.');
    }

    const story = await this.prisma.styleStory.findUnique({
      where: {
        id,
      },
    });

    if (!story) {
      throw new NotFoundException('Style story not found');
    }

    if (
      !Object.values(StyleStoryStatus).includes(dto.status) ||
      (dto.featured !== undefined && typeof dto.featured !== 'boolean')
    ) {
      throw new BadRequestException('Invalid Style Story status update.');
    }

    return this.prisma.styleStory.update({
      where: {
        id,
      },
      data: {
        status: dto.status,
        ...(dto.featured !== undefined && { featured: dto.featured }),
      },
    });
  }

  async remove(id: number) {
    if (!Number.isSafeInteger(id) || id < 1) {
      throw new BadRequestException('Invalid Style Story ID.');
    }

    const story = await this.prisma.styleStory.findUnique({
      where: {
        id,
      },
    });

    if (!story) {
      throw new NotFoundException('Style story not found');
    }

    return this.prisma.styleStory.delete({
      where: {
        id,
      },
    });
  }

  // =========================================================
  // CUSTOMER - CREATE STYLE STORY
  // =========================================================

  async create(userId: number, dto: CreateStyleStoryDto) {
    if (!Number.isSafeInteger(userId) || userId < 1) {
      throw new ForbiddenException('You must be logged in.');
    }

    const productId = dto.productId;
    if (!Number.isSafeInteger(productId) || productId < 1) {
      throw new BadRequestException('Product ID is required.');
    }

    if (
      typeof dto.story !== 'string' ||
      !dto.story.trim() ||
      dto.story.trim().length > 5000 ||
      !Number.isInteger(dto.rating) ||
      dto.rating < 1 ||
      dto.rating > 5 ||
      (dto.occasion !== undefined &&
        (typeof dto.occasion !== 'string' ||
          dto.occasion.trim().length > 100)) ||
      (dto.mediaUrl !== undefined && !isAllowedMediaUrl(dto.mediaUrl)) ||
      (dto.mediaType !== undefined &&
        !Object.values(StyleStoryMediaType).includes(dto.mediaType))
    ) {
      throw new BadRequestException('Invalid Style Story details.');
    }

    // =======================================================
    // CHECK PURCHASE
    // =======================================================

    const purchasedProduct = await this.prisma.orderItem.findFirst({
      where: {
        productId,

        order: {
          is: {
            userId,
            status: 'DELIVERED',
          },
        },
      },
    });

    if (!purchasedProduct) {
      throw new ForbiddenException(
        'You can share a Style Story only for a delivered product you purchased.',
      );
    }

    // =======================================================
    // PREVENT DUPLICATE STORY
    // =======================================================

    const existingStory = await this.prisma.styleStory.findFirst({
      where: {
        userId,
        productId,
      },
    });

    if (existingStory) {
      throw new ConflictException(
        'You have already shared a Style Story for this product.',
      );
    }

    // =======================================================
    // CREATE STORY
    // =======================================================

    return this.prisma.styleStory.create({
      data: {
        productId,
        userId,
        rating: dto.rating,
        story: dto.story.trim(),
        occasion: dto.occasion?.trim() || null,
        mediaUrl: dto.mediaUrl?.trim() || null,
        mediaType: dto.mediaType,
        status: 'PENDING',
        featured: false,
      },

      include: {
        product: {
          include: {
            images: true,
          },
        },

        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });
  }

  // =========================================================
  // CUSTOMER - UPLOAD IMAGE
  // =========================================================

  async uploadImage(data: { buffer: Buffer; mimetype: string }) {
    if (!isValidContentImage(data)) {
      throw new BadRequestException(
        'Upload a valid JPG, PNG or WEBP image no larger than 5 MB.',
      );
    }

    const result = await this.cloudinaryService.uploadImage(data);

    if (!isAllowedMediaUrl(result.secure_url)) {
      throw new BadRequestException('Cloudinary did not return a media URL.');
    }

    return {
      success: true,
      url: result.secure_url,
      publicId: result.public_id,
      mediaType: 'IMAGE',
    };
  }

  // =========================================================
  // CUSTOMER - UPLOAD VIDEO
  // =========================================================

  async uploadVideo(data: { buffer: Buffer; mimetype: string }) {
    if (
      !Buffer.isBuffer(data?.buffer) ||
      data.buffer.length === 0 ||
      data.buffer.length > MAX_STYLE_STORY_VIDEO_SIZE ||
      !STYLE_STORY_VIDEO_MIME_TYPES.has(data.mimetype) ||
      !hasExpectedVideoSignature(data.buffer, data.mimetype)
    ) {
      throw new BadRequestException(
        'Upload a valid MP4, WEBM, MOV or AVI video no larger than 50 MB.',
      );
    }

    const result = await this.cloudinaryService.uploadVideo(data);

    if (!isAllowedMediaUrl(result.secure_url)) {
      throw new BadRequestException('Cloudinary did not return a media URL.');
    }

    return {
      success: true,
      url: result.secure_url,
      publicId: result.public_id,
      mediaType: 'VIDEO',
    };
  }
}
