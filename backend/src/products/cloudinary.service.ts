import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);

  constructor() {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  // UPLOAD IMAGE

  uploadImage(file: {
    buffer: Buffer;
    mimetype: string;
  }): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: 'maad-fashions/products',
          resource_type: 'image',
        },
        (error, result) => {
          if (error || !result) {
            this.handleUploadError('Product image upload', error, reject);
            return;
          }

          resolve(result);
        },
      );

      uploadStream.end(file.buffer);
    });
  }

  // UPLOAD VIDEO

  uploadVideo(file: {
    buffer: Buffer;
    mimetype: string;
  }): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: 'maad-fashions/videos',
          resource_type: 'video',
        },
        (error, result) => {
          if (error || !result) {
            this.handleUploadError('Video upload', error, reject);
            return;
          }

          resolve(result);
        },
      );

      uploadStream.end(file.buffer);
    });
  }

  // UPLOAD CAROUSEL IMAGE

  uploadCarouselImage(file: {
    buffer: Buffer;
    mimetype: string;
  }): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: 'maad-fashions/carousel',
          resource_type: 'image',
        },
        (error, result) => {
          if (error || !result) {
            this.handleUploadError('Carousel image upload', error, reject);
            return;
          }

          resolve(result);
        },
      );

      uploadStream.end(file.buffer);
    });
  }

  // UPLOAD LARGE COLLECTION IMAGE

  uploadLargeCollectionImage(file: {
    buffer: Buffer;
    mimetype: string;
  }): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: 'maad-fashions/large-collections',
          resource_type: 'image',
        },
        (error, result) => {
          if (error || !result) {
            this.handleUploadError(
              'Large collection image upload',
              error,
              reject,
            );
            return;
          }

          resolve(result);
        },
      );

      uploadStream.end(file.buffer);
    });
  }

  private handleUploadError(
    operation: string,
    error: unknown,
    reject: (reason?: unknown) => void,
  ) {
    const statusCode =
      typeof error === 'object' &&
      error !== null &&
      'http_code' in error &&
      typeof error.http_code === 'number' &&
      Number.isInteger(error.http_code) &&
      error.http_code >= 100 &&
      error.http_code <= 599
        ? error.http_code
        : undefined;

    this.logger.error(
      `${operation} failed${statusCode ? ` (provider HTTP ${statusCode})` : ''}`,
    );
    reject(new InternalServerErrorException('Image upload failed'));
  }
}
