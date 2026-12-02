import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { TryOnService } from './tryon.service';

describe('TryOnService', () => {
  let service: TryOnService;
  const validPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('mock-image-data'),
  ]);

  beforeEach(() => {
    service = new TryOnService();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects unsupported MIME types and invalid image signatures', async () => {
    await expect(
      service.generateTryOn(
        validPng,
        'image/gif',
        'https://images.example/image.png',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.generateTryOn(
        Buffer.from('not an image'),
        'image/png',
        'https://images.example/image.png',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects oversized person images before any external work', async () => {
    const oversizedImage = Buffer.alloc(5 * 1024 * 1024 + 1);
    const fetchSpy = jest.spyOn(global, 'fetch');

    await expect(
      service.generateTryOn(
        oversizedImage,
        'image/png',
        'https://images.example/image.png',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    'https://127.0.0.1/latest/meta-data',
    'https://[::1]/private',
    'https://localhost/private',
    'https://images.example/redirect?next=http://169.254.169.254/',
  ])('does not fetch garment URL %s', async (garmentUrl) => {
    const fetchSpy = jest.spyOn(global, 'fetch');

    await expect(
      service.generateTryOn(validPng, 'image/png', garmentUrl),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects non-HTTPS garment URLs', async () => {
    await expect(
      service.generateTryOn(validPng, 'image/png', 'http://127.0.0.1/private'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
