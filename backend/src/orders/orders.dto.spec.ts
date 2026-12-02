import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateOrderDto } from './dto/create-order.dto';

describe('CreateOrderDto', () => {
  const validOrder = {
    customer: {
      name: 'Customer',
      email: ' customer@example.com ',
      phone: '1234567890',
      address: '1 Main Street',
      city: 'City',
      state: 'State',
      pincode: '12345',
    },
    items: [{ id: '8', quantity: '2' }],
    paymentMethod: 'cod',
  };

  it('accepts valid shipping details, numeric item strings, and COD', async () => {
    const dto = plainToInstance(CreateOrderDto, validOrder);
    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.customer.email).toBe('customer@example.com');
    expect(dto.items[0].id).toBe(8);
    expect(dto.items[0].quantity).toBe(2);
    expect(dto.paymentMethod).toBe('COD');
  });

  it('rejects unsupported payment methods and invalid quantities', async () => {
    const dto = plainToInstance(CreateOrderDto, {
      ...validOrder,
      items: [{ id: '8', quantity: '0' }],
      paymentMethod: 'card',
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['items', 'paymentMethod']),
    );
  });
});
