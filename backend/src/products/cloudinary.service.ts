import {
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

import { v2 as cloudinary } from 'cloudinary';

import {
  MediaUploadResult,
  saveLocalMedia,
} from '../media/local-media-storage';
import { isLocalMediaEnabled } from '../media/media-url';

type CloudinaryEnv = {
  NODE_ENV?: string;
  MEDIA_STORAGE?: string;
  PUBLIC_API_URL?: string;
  CLOUDINARY_CLOUD_NAME?: string;
  CLOUDINARY_API_KEY?: string;
  CLOUDINARY_API_SECRET?: string;
};

export type CloudinaryCredentials = {
  cloud_name: string;
  api_key: string;
  api_secret: string;
};

/**
 * Reads the Cloudinary settings. Returns the credentials, or null when
 * uploads go to local disk (development) or Cloudinary is not configured
 * outside production. In production a missing or malformed value is a
 * startup error. Messages name the variable, never its value.
 */
export function resolveCloudinaryConfig(
  env: CloudinaryEnv = process.env,
): CloudinaryCredentials | null {
  if (isLocalMediaEnabled(env)) {
    return null;
  }

  const cloudName = (env.CLOUDINARY_CLOUD_NAME ?? '').trim();
  const apiKey = (env.CLOUDINARY_API_KEY ?? '').trim();
  const apiSecret = (env.CLOUDINARY_API_SECRET ?? '').trim();

  if (!cloudName && !apiKey && !apiSecret && env.NODE_ENV !== 'production') {
    return null;
  }

  const problems: string[] = [];
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(cloudName)) {
    problems.push('CLOUDINARY_CLOUD_NAME');
  }
  if (!/^\d{6,32}$/.test(apiKey)) {
    problems.push('CLOUDINARY_API_KEY (digits only)');
  }
  if (!/^[A-Za-z0-9_-]{10,128}$/.test(apiSecret)) {
    problems.push('CLOUDINARY_API_SECRET');
  }
  if (problems.length > 0) {
    throw new Error(
      `Cloudinary is not configured correctly. Missing or invalid: ${problems.join(', ')}.`,
    );
  }

  return { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret };
}

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);
  private readonly configured: boolean;

  constructor() {
    const credentials = resolveCloudinaryConfig();
    this.configured = credentials !== null;
    if (credentials) {
      cloudinary.config({ ...credentials, secure: true });
    }
  }

  /** Outside production, a missing Cloudinary setup fails clearly per upload. */
  private requireCloud(operation: string) {
    if (!this.configured) {
      this.logger.error(`${operation} failed: Cloudinary is not configured`);
      throw new ServiceUnavailableException(
        'Image uploads are not configured on this server.',
      );
    }
  }

  // UPLOAD IMAGE

  uploadImage(file: {
    buffer: Buffer;
    mimetype: string;
  }): Promise<MediaUploadResult> {
    if (isLocalMediaEnabled()) {
      return this.saveLocally(file, 'products', 'Product image upload');
    }

    this.requireCloud('Product image upload');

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
  }): Promise<MediaUploadResult> {
    if (isLocalMediaEnabled()) {
      return this.saveLocally(file, 'videos', 'Video upload');
    }

    this.requireCloud('Video upload');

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
  }): Promise<MediaUploadResult> {
    if (isLocalMediaEnabled()) {
      return this.saveLocally(file, 'carousel', 'Carousel image upload');
    }

    this.requireCloud('Carousel image upload');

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
  }): Promise<MediaUploadResult> {
    if (isLocalMediaEnabled()) {
      return this.saveLocally(
        file,
        'large-collections',
        'Large collection image upload',
      );
    }

    this.requireCloud('Large collection image upload');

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

  // Development only (MEDIA_STORAGE=local): store on local disk instead of
  // the cloud provider. Production never reaches this path.
  private async saveLocally(
    file: { buffer: Buffer; mimetype: string },
    folder: string,
    operation: string,
  ): Promise<MediaUploadResult> {
    try {
      return await saveLocalMedia(file, folder);
    } catch {
      this.logger.error(`${operation} failed (local storage)`);
      throw new InternalServerErrorException('Image upload failed');
    }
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
