import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';

import { CarouselService } from './carousel.service';
import {
  CreateCarouselImageDto,
  CarouselImageFieldsDto,
  UpdateCarouselImageDto,
} from './dto/carousel-image.dto';
import {
  isContentImageMimeType,
  MAX_CONTENT_IMAGE_SIZE,
} from '../content-validation';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { RolesGuard } from '../auth/guards/roles.guard';

import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';
import { Audited } from '../audit/audited.decorator';

@Controller('carousel')
export class CarouselController {
  constructor(private readonly carouselService: CarouselService) {}

  // ==========================================
  // PUBLIC
  // GET /carousel
  // ==========================================

  @Get()
  async getActiveImages() {
    return this.carouselService.getActiveImages();
  }

  // ==========================================
  // ADMIN
  // GET /carousel/admin
  // ==========================================

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  async getAllImages() {
    return this.carouselService.getAllImages();
  }

  // ==========================================
  // ADMIN
  // POST /carousel/upload
  // UPLOAD IMAGE TO CLOUDINARY + CREATE RECORD
  // ==========================================

  @Post('upload')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_CONTENT_IMAGE_SIZE },
      fileFilter: (_req, file, callback) => {
        if (!isContentImageMimeType(file.mimetype)) {
          return callback(
            new BadRequestException(
              'Upload a JPG, PNG or WEBP image no larger than 5 MB.',
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  @Audited('CAROUSEL_IMAGE_CREATED', 'CarouselImage')
  async uploadImage(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: CarouselImageFieldsDto,
  ) {
    if (!file) {
      throw new BadRequestException('Carousel image is required.');
    }

    return this.carouselService.uploadImage(file, body);
  }

  // ==========================================
  // ADMIN
  // POST /carousel
  //
  // KEEP THIS FOR EXISTING URL-BASED RECORDS
  // ==========================================

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Audited('CAROUSEL_IMAGE_CREATED', 'CarouselImage')
  async createImage(@Body() body: CreateCarouselImageDto) {
    return this.carouselService.createImage(body);
  }

  // ==========================================
  // ADMIN
  // PATCH /carousel/:id
  // ==========================================

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Audited('CAROUSEL_IMAGE_UPDATED', 'CarouselImage')
  async updateImage(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateCarouselImageDto,
  ) {
    return this.carouselService.updateImage(id, body);
  }

  // ==========================================
  // ADMIN
  // DELETE /carousel/:id
  // ==========================================

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Audited('CAROUSEL_IMAGE_DELETED', 'CarouselImage')
  async deleteImage(@Param('id', ParseIntPipe) id: number) {
    return this.carouselService.deleteImage(id);
  }
}
