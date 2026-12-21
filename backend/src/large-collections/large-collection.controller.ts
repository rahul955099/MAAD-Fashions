import {
  BadRequestException,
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
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';

import { LargeCollectionService } from './large-collection.service';
import {
  CreateLargeCollectionImageDto,
  UpdateLargeCollectionImageDto,
  UploadLargeCollectionImageDto,
} from './dto/large-collection-image.dto';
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

@Controller('large-collections')
export class LargeCollectionController {
  constructor(
    private readonly largeCollectionService: LargeCollectionService,
  ) {}

  // PUBLIC

  @Get()
  async getActiveImages() {
    return this.largeCollectionService.getActiveImages();
  }

  // ADMIN

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  async getAllImages() {
    return this.largeCollectionService.getAllImages();
  }

  // UPLOAD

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
  async uploadImage(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: UploadLargeCollectionImageDto,
  ) {
    if (!file) {
      throw new BadRequestException('Large collection image is required.');
    }

    return this.largeCollectionService.uploadImage(file, body);
  }

  // CREATE

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Audited('LARGE_COLLECTION_IMAGE_CREATED', 'LargeCollectionImage')
  async createImage(@Body() body: CreateLargeCollectionImageDto) {
    return this.largeCollectionService.createImage(body);
  }

  // UPDATE

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Audited('LARGE_COLLECTION_IMAGE_UPDATED', 'LargeCollectionImage')
  async updateImage(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateLargeCollectionImageDto,
  ) {
    return this.largeCollectionService.updateImage(id, body);
  }

  // DELETE

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Audited('LARGE_COLLECTION_IMAGE_DELETED', 'LargeCollectionImage')
  async deleteImage(@Param('id', ParseIntPipe) id: number) {
    return this.largeCollectionService.deleteImage(id);
  }
}
