import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateContactMessageDto } from './dto/create-contact-message.dto';
import { ContactService } from './contact.service';

describe('ContactService', () => {
  let service: ContactService;
  const prisma = {
    contactMessage: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.contactMessage.create.mockResolvedValue({ id: 12 });
    prisma.contactMessage.findMany.mockResolvedValue([]);
    prisma.contactMessage.findUnique.mockResolvedValue({ id: 12 });
    prisma.contactMessage.delete.mockResolvedValue({ id: 12 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [ContactService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<ContactService>(ContactService);
  });

  it('stores the validated contact fields without sending email', async () => {
    const dto: CreateContactMessageDto = {
      name: 'Customer',
      email: 'customer@example.com',
      message: 'Please contact me.',
    };

    await service.createContact(dto);

    expect(prisma.contactMessage.create).toHaveBeenCalledWith({
      data: {
        name: dto.name,
        email: dto.email,
        message: dto.message,
      },
    });
  });

  it('lists contact submissions newest first', async () => {
    await service.getAllContacts();

    expect(prisma.contactMessage.findMany).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
    });
  });

  it('retrieves and deletes an existing contact message by ID', async () => {
    await service.getContactById(12);
    await expect(service.deleteContact(12)).resolves.toEqual({ id: 12 });

    expect(prisma.contactMessage.findUnique).toHaveBeenCalledWith({
      where: { id: 12 },
    });
    expect(prisma.contactMessage.delete).toHaveBeenCalledWith({
      where: { id: 12 },
    });
  });

  it('returns not found when the contact message does not exist', async () => {
    prisma.contactMessage.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(
        'Record to delete does not exist.',
        { code: 'P2025', clientVersion: 'test' },
      ),
    );

    await service.deleteContact(404).then(
      () => {
        throw new Error('Expected deleting a missing contact to fail');
      },
      (error: unknown) => {
        expect(error).toBeInstanceOf(NotFoundException);
        if (error instanceof NotFoundException) {
          expect(error.getStatus()).toBe(404);
        }
      },
    );
  });
});
