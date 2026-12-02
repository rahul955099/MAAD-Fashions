import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';

import {
  isContentImageMimeType,
  MAX_CONTENT_IMAGE_SIZE,
} from '../content-validation';
import { TryOnService } from './tryon.service';
import { TryOnRequestDto } from './dto/tryon-request.dto';
import { TryOnDisabledGuard } from './tryon-disabled.guard';

@Controller('tryon')
export class TryOnController {
  constructor(private readonly tryOnService: TryOnService) {}

  @Post()
  @UseGuards(TryOnDisabledGuard)
  @UseInterceptors(
    FileInterceptor('person', {
      limits: {
        fileSize: MAX_CONTENT_IMAGE_SIZE,
        files: 1,
        fields: 2,
        parts: 3,
        fieldNameSize: 100,
        fieldSize: 4096,
      },
      fileFilter: (_request, file, callback) => {
        if (!isContentImageMimeType(file.mimetype)) {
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
  async tryOn(
    @UploadedFile() person: Express.Multer.File | undefined,
    @Body() body: TryOnRequestDto,
  ) {
    if (!person) {
      throw new BadRequestException('Please upload a person image');
    }

    const result = await this.tryOnService.generateTryOn(
      person.buffer,
      person.mimetype,
      body.garmentUrl,
    );

    return {
      success: true,
      imageUrl: result,
    };
  }
}
