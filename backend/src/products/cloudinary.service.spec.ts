import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { PassThrough } from 'node:stream';
import { v2 as cloudinary } from 'cloudinary';

import {
  CloudinaryService,
  resolveCloudinaryConfig,
} from './cloudinary.service';

// Fake, well-formed values. Never real credentials.
const FAKE = {
  CLOUDINARY_CLOUD_NAME: 'maad-test-cloud',
  CLOUDINARY_API_KEY: '123456789012345',
  CLOUDINARY_API_SECRET: 'fake_secret_value_abc123',
};
const KEYS = [...Object.keys(FAKE), 'MEDIA_STORAGE'] as const;

describe('CloudinaryService', () => {
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

  beforeEach(() => {
    Object.assign(process.env, FAKE);
    delete process.env.MEDIA_STORAGE;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('returns a generic error and logs only safe provider diagnostics', async () => {
    const providerError = {
      message: 'provider detail containing private information',
      name: 'Error',
      http_code: 503,
    };
    const uploadSpy = jest
      .spyOn(cloudinary.uploader, 'upload_stream')
      .mockImplementation((...args: unknown[]) => {
        const callback = args[1] as
          ((error?: typeof providerError) => void) | undefined;
        queueMicrotask(() => callback?.(providerError));
        return new PassThrough();
      });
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

  it('fails each upload clearly (503) when Cloudinary is not configured outside production', () => {
    for (const key of Object.keys(FAKE)) delete process.env[key];
    const uploadSpy = jest.spyOn(cloudinary.uploader, 'upload_stream');
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const service = new CloudinaryService();
    const file = { buffer: Buffer.from('x'), mimetype: 'image/png' };

    for (const upload of [
      () => service.uploadImage(file),
      () => service.uploadVideo(file),
      () => service.uploadCarouselImage(file),
      () => service.uploadLargeCollectionImage(file),
    ]) {
      let thrown: unknown;
      try {
        void upload();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ServiceUnavailableException);
      expect((thrown as ServiceUnavailableException).message).toBe(
        'Image uploads are not configured on this server.',
      );
    }
    expect(uploadSpy).not.toHaveBeenCalled();
  });
});

describe('resolveCloudinaryConfig', () => {
  const prod = { NODE_ENV: 'production', ...FAKE };

  it('returns the credentials when all three values are well formed', () => {
    expect(resolveCloudinaryConfig(prod)).toEqual({
      cloud_name: 'maad-test-cloud',
      api_key: '123456789012345',
      api_secret: 'fake_secret_value_abc123',
    });
  });

  it('refuses to start in production when Cloudinary is not configured', () => {
    expect(() => resolveCloudinaryConfig({ NODE_ENV: 'production' })).toThrow(
      /CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY \(digits only\), CLOUDINARY_API_SECRET/,
    );
  });

  it.each([
    ['CLOUDINARY_CLOUD_NAME', { CLOUDINARY_CLOUD_NAME: 'bad name/' }],
    ['CLOUDINARY_API_KEY', { CLOUDINARY_API_KEY: 'placeholder' }],
    ['CLOUDINARY_API_SECRET', { CLOUDINARY_API_SECRET: 'short' }],
    ['CLOUDINARY_API_SECRET', { CLOUDINARY_API_SECRET: '' }],
  ])('names the invalid variable %s without echoing values', (name, change) => {
    const env = { ...prod, ...change };
    let message = '';
    try {
      resolveCloudinaryConfig(env);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain(name);
    for (const value of Object.values(env)) {
      if (value && value !== 'production') expect(message).not.toContain(value);
    }
  });

  it('a partial setup is an error in every environment', () => {
    expect(() =>
      resolveCloudinaryConfig({
        NODE_ENV: 'development',
        CLOUDINARY_CLOUD_NAME: 'maad',
      }),
    ).toThrow(/CLOUDINARY_API_KEY/);
  });

  it('needs nothing outside production when unset, or with local disk storage', () => {
    expect(resolveCloudinaryConfig({ NODE_ENV: 'development' })).toBeNull();
    expect(
      resolveCloudinaryConfig({
        NODE_ENV: 'development',
        MEDIA_STORAGE: 'local',
        PUBLIC_API_URL: 'http://localhost:3000',
      }),
    ).toBeNull();
  });

  it('never allows local disk storage in production', () => {
    expect(() =>
      resolveCloudinaryConfig({ ...prod, MEDIA_STORAGE: 'local' }),
    ).toThrow(/MEDIA_STORAGE=local/);
  });
});
