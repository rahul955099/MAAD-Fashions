import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

import { isHttpsUrl, isValidContentImage } from '../content-validation';

@Injectable()
export class TryOnService {
  async generateTryOn(
    personBuffer: Buffer,
    personMimeType: string,
    garmentUrl: string,
  ): Promise<string> {
    if (
      !isValidContentImage({ buffer: personBuffer, mimetype: personMimeType })
    ) {
      throw new BadRequestException(
        'Upload a valid JPG, PNG or WEBP image no larger than 5 MB.',
      );
    }

    if (!isHttpsUrl(garmentUrl)) {
      throw new BadRequestException('Garment image URL must use HTTPS.');
    }

    throw new ServiceUnavailableException(
      'Virtual try-on is temporarily unavailable while secure image fetching is configured.',
    );
  }
}
