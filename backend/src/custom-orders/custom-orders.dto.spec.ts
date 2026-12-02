import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateCustomOrderDto } from './dto/create-custom-order.dto';
import { UpdateCustomOrderStatusDto } from './dto/update-custom-order-status.dto';
import { CustomOrderStatus } from '../generated/prisma/enums';

describe('Custom order DTOs', () => {
  it('validates custom order fields while accepting legacy frontend metadata', async () => {
    const dto = plainToInstance(CreateCustomOrderDto, {
      description: ' Custom dress request ',
      dressType: ' Frock ',
      budget: '2500.50',
      measurements: { chest: 34 },
      productId: '4',
      productName: 'Sample Dress',
      productPrice: '1500',
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.description).toBe('Custom dress request');
    expect(dto.budget).toBe(2500.5);
    expect(dto.productId).toBe(4);
  });

  it('rejects invalid budget and non-object measurements', async () => {
    const dto = plainToInstance(CreateCustomOrderDto, {
      dressType: 'Frock',
      budget: '-1',
      measurements: ['invalid'],
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['budget', 'measurements']),
    );
  });

  it('accepts known custom-order statuses and rejects unknown values', async () => {
    const valid = plainToInstance(UpdateCustomOrderStatusDto, {
      status: CustomOrderStatus.REVIEWING,
    });
    const invalid = plainToInstance(UpdateCustomOrderStatusDto, {
      status: 'UNKNOWN',
    });

    expect(await validate(valid)).toHaveLength(0);
    expect(await validate(invalid)).toHaveLength(1);
  });
});
