import { Logger } from '@nestjs/common';
import { PassThrough } from 'node:stream';
import { v2 as cloudinary } from 'cloudinary';

import { CloudinaryService } from './cloudinary.service';

describe('CloudinaryService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns a generic error and logs only safe provider diagnostics', async () => {
    const providerError = {
      message: 'provider detail containing private information',
      name: 'Error',
      http_code: 503,
    };
    const uploadSpy = jest
      .spyOn(cloudinary.uploader, 'upload_stream')
      .mockImplementation(((...args: unknown[]) => {
        const callback = args[1] as
          ((error?: typeof providerError) => void) | undefined;
        queueMicrotask(() => callback?.(providerError));
        return new PassThrough();
      }) as typeof cloudinary.uploader.upload_stream);
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const service = new CloudinaryService();

    await expect(
      service.uploadImage({
        buffer: Buffer.from('local test'),
        mimetype: 'image/png',
      }),
    ).rejects.toMatchObject({
      status: 500,
      response: {
        statusCode: 500,
        message: 'Image upload failed',
      },
    });

    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(loggerSpy).toHaveBeenCalledWith(
      'Product image upload failed (provider HTTP 503)',
    );
    expect(JSON.stringify(loggerSpy.mock.calls)).not.toContain(
      providerError.message,
    );
  });
});
