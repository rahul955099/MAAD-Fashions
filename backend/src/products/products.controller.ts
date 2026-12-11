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
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { ProductsService } from './products.service';
import type { ProductListQuery } from './products.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';
import { CreateStandaloneVideoDto } from './dto/create-standalone-video.dto';
import { ProductInputDto, UpdateProductDto } from './dto/product-input.dto';
import { Audited } from '../audit/audited.decorator';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-msvideo',
]);

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // =========================================================
  // GET ALL PRODUCTS
  // =========================================================
  @Get()
  async findAll(@Query() query: ProductListQuery) {
    return this.productsService.findAll(false, query);
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.PRODUCTS_MANAGE)
  async findAllForAdmin(@Query() query: ProductListQuery) {
    return this.productsService.findAll(true, query);
  }

  // =========================================================
  // GET STANDALONE VIDEOS
  // =========================================================
  @Get('standalone-videos')
  async findStandaloneVideos() {
    return this.productsService.findStandaloneVideos();
  }

  // =========================================================
  // GET SINGLE PRODUCT
  // =========================================================
  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.findOne(id);
  }

  // =========================================================
  // UPLOAD IMAGE
  // =========================================================
  @Post('upload-image')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.PRODUCTS_MANAGE)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },

      fileFilter: (_req, file, callback) => {
        if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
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
  async uploadImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Image file is required.');
    }

    return this.productsService.uploadImage({
      buffer: file.buffer,
      mimetype: file.mimetype,
    });
  }

  // =========================================================
  // UPLOAD VIDEO
  // =========================================================
  @Post('upload-video')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.PRODUCTS_MANAGE)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 50 * 1024 * 1024,
      },

      fileFilter: (_req, file, callback) => {
        if (!ALLOWED_VIDEO_MIME_TYPES.has(file.mimetype)) {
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
  async uploadVideo(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Video file is required.');
    }

    return this.productsService.uploadVideo({
      buffer: file.buffer,
      mimetype: file.mimetype,
    });
  }

  // =========================================================
  // CREATE STANDALONE VIDEO
  // =========================================================
  @Post('standalone-video')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.PRODUCTS_MANAGE)
  @Audited('STANDALONE_VIDEO_CREATED', 'StandaloneVideo')
  async createStandaloneVideo(@Body() data: CreateStandaloneVideoDto) {
    return this.productsService.createStandaloneVideo(data);
  }

  // =========================================================
  // CREATE PRODUCT
  // =========================================================
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.PRODUCTS_MANAGE)
  @Audited('PRODUCT_CREATED', 'Product')
  async create(@Body() data: ProductInputDto) {
    return this.productsService.create(data);
  }

  // =========================================================
  // UPDATE PRODUCT
  // =========================================================
  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.PRODUCTS_MANAGE)
  @Audited('PRODUCT_UPDATED', 'Product')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() data: UpdateProductDto,
  ) {
    return this.productsService.update(id, data);
  }

  // =========================================================
  // DELETE STANDALONE VIDEO
  // =========================================================
  @Delete('standalone-videos/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.PRODUCTS_MANAGE)
  @Audited('STANDALONE_VIDEO_DELETED', 'StandaloneVideo')
  async removeStandaloneVideo(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.removeStandaloneVideo(id);
  }

  // =========================================================
  // DELETE PRODUCT
  // =========================================================
  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.PRODUCTS_MANAGE)
  @Audited('PRODUCT_DELETED', 'Product')
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.remove(id);
  }
}
