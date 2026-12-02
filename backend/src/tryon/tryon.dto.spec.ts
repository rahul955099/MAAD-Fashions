import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { TryOnRequestDto } from './dto/tryon-request.dto';

describe('TryOnRequestDto', () => {
  it('accepts a bounded HTTPS URL and optional category', async () => {
    const dto = plainToInstance(TryOnRequestDto, {
      garmentUrl: 'https://images.example/image.png',
      garmentCategory: 'Frock',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects insecure or oversized URL fields and invalid category types', async () => {
    const dto = plainToInstance(TryOnRequestDto, {
      garmentUrl: 'http://localhost/private',
      garmentCategory: 12,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['garmentUrl', 'garmentCategory']),
    );
  });
});
