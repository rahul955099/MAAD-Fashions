import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateContactMessageDto } from './dto/create-contact-message.dto';

describe('CreateContactMessageDto', () => {
  it('trims the name and normalizes the email', async () => {
    const dto = plainToInstance(CreateContactMessageDto, {
      name: ' Customer ',
      email: ' CUSTOMER@EXAMPLE.COM ',
      message: '  Hello MAAD Fashions.  ',
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.name).toBe('Customer');
    expect(dto.email).toBe('customer@example.com');
    expect(dto.message).toBe('Hello MAAD Fashions.');
  });

  it('rejects invalid email and empty message', async () => {
    const dto = plainToInstance(CreateContactMessageDto, {
      name: 'Customer',
      email: 'not-an-email',
      message: '   ',
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['email', 'message']),
    );
  });
});
