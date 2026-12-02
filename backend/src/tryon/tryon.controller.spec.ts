import { BadRequestException } from '@nestjs/common';
import { TryOnController } from './tryon.controller';
import { TryOnService } from './tryon.service';

describe('TryOnController', () => {
  let controller: TryOnController;
  const tryOnService: jest.Mocked<Pick<TryOnService, 'generateTryOn'>> = {
    generateTryOn: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new TryOnController(tryOnService);
  });

  it('rejects a missing person image', async () => {
    await expect(
      controller.tryOn(undefined, {
        garmentUrl: 'https://images.example/image.png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(tryOnService.generateTryOn).not.toHaveBeenCalled();
  });

  it('passes validated image metadata and DTO data to the service', async () => {
    tryOnService.generateTryOn.mockRejectedValue(new Error('Try-on disabled'));

    await expect(
      controller.tryOn(
        {
          buffer: Buffer.from('image'),
          mimetype: 'image/png',
        } as Express.Multer.File,
        {
          garmentUrl: 'https://images.example/image.png',
          garmentCategory: 'Frock',
        },
      ),
    ).rejects.toThrow('Try-on disabled');

    expect(tryOnService.generateTryOn).toHaveBeenCalledWith(
      Buffer.from('image'),
      'image/png',
      'https://images.example/image.png',
    );
  });
});
