import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { CustomersService } from './customers.service';

describe('CustomersService', () => {
  let service: CustomersService;
  const prisma = {
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.findFirst.mockResolvedValue({ id: 8 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<CustomersService>(CustomersService);
  });

  it('lists only customers and selects non-sensitive fields', async () => {
    await service.getAllCustomers();

    const query = prisma.user.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ role: 'CUSTOMER' });
    expect(query.select).toMatchObject({
      id: true,
      name: true,
      email: true,
      phone: true,
    });
    expect(query.select).not.toHaveProperty('passwordHash');
  });

  it('retrieves a customer by ID while enforcing the customer role filter', async () => {
    await service.getCustomerById(8);

    const query = prisma.user.findFirst.mock.calls[0][0];
    expect(query.where).toEqual({ id: 8, role: 'CUSTOMER' });
    expect(query.select).not.toHaveProperty('passwordHash');
  });

  it('returns not found when the ID is not a customer', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(service.getCustomerById(404)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
