import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateOrderDto } from './dto/create-order.dto';

describe('CreateOrderDto', () => {
  const validOrder = {
    customer: {
      name: 'Customer',
      email: ' customer@example.com ',
      phone: '9876543210',
      address: '1 Main Street',
      city: 'City',
      state: 'State',
      pincode: '500001',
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

  it.each([
    ['phone', 'abc'],
    ['phone', '1234567890'],
    ['phone', '98765'],
    ['pincode', '12'],
    ['pincode', '012345'],
    ['pincode', '50000A'],
  ])(
    'rejects an undeliverable %s (%s), like saved addresses do',
    async (field, value) => {
      const dto = plainToInstance(CreateOrderDto, {
        ...validOrder,
        customer: { ...validOrder.customer, [field]: value },
      });

      const errors = await validate(dto);
      const customerErrors = errors.find(
        (error) => error.property === 'customer',
      );

      expect(customerErrors?.children?.map((child) => child.property)).toEqual([
        field,
      ]);
    },
  );

  it.each(['+91 9876543210', '09876543210', '6000000000'])(
    'accepts Indian mobile format %s',
    async (phone) => {
      const dto = plainToInstance(CreateOrderDto, {
        ...validOrder,
        customer: { ...validOrder.customer, phone },
      });
      expect(await validate(dto)).toHaveLength(0);
    },
  );
});
