import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

describe('authentication DTOs', () => {
  it('normalizes valid registration fields and rejects a weak password', async () => {
    const validDto = plainToInstance(RegisterDto, {
      name: ' Customer ',
      email: ' CUSTOMER@EXAMPLE.COM ',
      password: 'StrongPass1',
    });

    expect(validDto.name).toBe('Customer');
    expect(validDto.email).toBe('customer@example.com');
    await expect(validate(validDto)).resolves.toHaveLength(0);

    const invalidDto = plainToInstance(RegisterDto, {
      name: '   ',
      email: 'not-an-email',
      password: 'weakpass',
    });
    const errors = await validate(invalidDto);

    expect(errors.map(({ property }) => property)).toEqual(
      expect.arrayContaining(['name', 'email', 'password']),
    );
  });

  it('normalizes login email and rejects missing credentials', async () => {
    const validDto = plainToInstance(LoginDto, {
      email: ' CUSTOMER@EXAMPLE.COM ',
      password: 'StrongPass1',
    });

    expect(validDto.email).toBe('customer@example.com');
    await expect(validate(validDto)).resolves.toHaveLength(0);

    const invalidDto = plainToInstance(LoginDto, {
      email: 'invalid',
      password: '',
    });
    const errors = await validate(invalidDto);

    expect(errors.map(({ property }) => property)).toEqual(
      expect.arrayContaining(['email', 'password']),
    );
  });

  it('requires the password complexity policy for password changes', async () => {
    const dto = plainToInstance(ChangePasswordDto, {
      currentPassword: 'CurrentPass1',
      newPassword: 'lowercaseonly',
    });
    const errors = await validate(dto);

    expect(errors.map(({ property }) => property)).toContain('newPassword');
  });
});
