import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateStallDto } from './dto/create-stall.dto';
import { UpdateStallDto } from './dto/update-stall.dto';

describe('Stall DTOs', () => {
  it('trims and validates required stall fields', async () => {
    const dto = plainToInstance(CreateStallDto, {
      date: ' 2026-12-01 ',
      fullDate: ' December 1, 2026 ',
      time: ' 10:00 AM ',
      location: ' City Hall ',
      isActive: true,
    });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.date).toBe('2026-12-01');
    expect(dto.location).toBe('City Hall');
  });

  it('rejects blank required fields and non-boolean active state', async () => {
    const dto = plainToInstance(CreateStallDto, {
      date: '2026-12-01',
      fullDate: 'December 1, 2026',
      time: '10:00 AM',
      location: ' ',
      isActive: 'false',
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['location', 'isActive']),
    );
  });

  it('allows valid partial stall updates', async () => {
    const dto = plainToInstance(UpdateStallDto, { location: ' City Hall ' });

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.location).toBe('City Hall');
  });
});
