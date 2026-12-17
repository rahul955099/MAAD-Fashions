import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UnauthorizedException,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';

import { StyleStoriesService } from './style-stories.service';
import { CreateStyleStoryDto } from './dto/create-style-story.dto';
import { UpdateStyleStoryStatusDto } from './dto/update-style-story-status.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';
import { Audited } from '../audit/audited.decorator';

type AuthenticatedRequest = Request & {
  user?: {
    sub?: number;
  };
};

@Controller('style-stories')
export class StyleStoriesController {
  constructor(private readonly styleStoriesService: StyleStoriesService) {}

  // =========================================================
  // PUBLIC - ALL APPROVED STORIES
  // =========================================================

  @Get()
  findApproved() {
    return this.styleStoriesService.findApproved();
  }

  // =========================================================
  // PUBLIC - FEATURED STORIES
  // =========================================================

  @Get('featured')
  findFeatured() {
    return this.styleStoriesService.findFeatured();
  }

  // =========================================================
  // PUBLIC - STORIES FOR ONE PRODUCT
  // =========================================================

  @Get('product/:productId')
  findByProduct(@Param('productId', ParseIntPipe) productId: number) {
    return this.styleStoriesService.findByProduct(productId);
  }

  // =========================================================
  // CUSTOMER - UPLOAD IMAGE
  // =========================================================

  @UseGuards(JwtAuthGuard)
  @Post('upload-image')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },

      fileFilter: (_req, file, callback) => {
        const allowedTypes = [
          'image/jpeg',
          'image/jpg',
          'image/png',
          'image/webp',
        ];

        if (!allowedTypes.includes(file.mimetype)) {
          return callback(
            new BadRequestException(
              'Only JPG, PNG and WEBP images are allowed.',
            ),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  async uploadImage(@UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) {
      throw new BadRequestException('Image file is required.');
    }

    return this.styleStoriesService.uploadImage({
      buffer: file.buffer,
      mimetype: file.mimetype,
    });
  }

  // =========================================================
  // CUSTOMER - UPLOAD VIDEO
  // =========================================================

  @UseGuards(JwtAuthGuard)
  @Post('upload-video')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 50 * 1024 * 1024,
      },

      fileFilter: (_req, file, callback) => {
        const allowedTypes = [
          'video/mp4',
          'video/webm',
          'video/quicktime',
          'video/x-msvideo',
        ];

        if (!allowedTypes.includes(file.mimetype)) {
          return callback(
            new BadRequestException(
              'Only MP4, WEBM, MOV and AVI videos are allowed.',
            ),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  async uploadVideo(@UploadedFile() file: Express.Multer.File | undefined) {
    if (!file) {
      throw new BadRequestException('Video file is required.');
    }

    return this.styleStoriesService.uploadVideo({
      buffer: file.buffer,
      mimetype: file.mimetype,
    });
  }

  // =========================================================
  // CUSTOMER - CREATE STYLE STORY
  // =========================================================

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreateStyleStoryDto) {
    return this.styleStoriesService.create(
      this.getAuthenticatedUserId(req),
      dto,
    );
  }

  // =========================================================
  // CUSTOMER - MY STORIES
  // =========================================================

  @UseGuards(JwtAuthGuard)
  @Get('my-stories')
  findMyStories(@Req() req: AuthenticatedRequest) {
    return this.styleStoriesService.findMyStories(
      this.getAuthenticatedUserId(req),
    );
  }

  // =========================================================
  // ADMIN - ALL STORIES
  // =========================================================

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Get('admin/all')
  findAllForAdmin() {
    return this.styleStoriesService.findAllForAdmin();
  }

  // =========================================================
  // ADMIN - APPROVE / REJECT / FEATURE
  // =========================================================

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Patch('admin/:id')
  @Audited('STYLE_STORY_UPDATED', 'StyleStory')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStyleStoryStatusDto,
  ) {
    return this.styleStoriesService.updateStatus(id, dto);
  }

  // =========================================================
  // ADMIN - DELETE STORY
  // =========================================================
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Delete('admin/:id')
  @Audited('STYLE_STORY_DELETED', 'StyleStory')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.styleStoriesService.remove(id);
  }

  private getAuthenticatedUserId(req: AuthenticatedRequest): number {
    const userId = req.user?.sub;

    if (
      typeof userId !== 'number' ||
      !Number.isSafeInteger(userId) ||
      userId < 1
    ) {
      throw new UnauthorizedException('Please login first.');
    }

    return userId;
  }
}
