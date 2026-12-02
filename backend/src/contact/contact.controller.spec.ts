import 'reflect-metadata';

import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { ContactController } from './contact.controller';
import { ContactService } from './contact.service';

describe('ContactController authorization', () => {
  let controller: ContactController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ContactController],
      providers: [{ provide: ContactService, useValue: {} }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<ContactController>(ContactController);
  });

  it('keeps form submission public and restricts administration to ADMIN', () => {
    const createContact = ContactController.prototype.createContact;
    expect(Reflect.getMetadata(GUARDS_METADATA, createContact)).toEqual([
      ThrottlerGuard,
    ]);

    for (const handler of [
      ContactController.prototype.getAllContacts,
      ContactController.prototype.getContactById,
      ContactController.prototype.deleteContact,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    }

    expect(controller).toBeDefined();
  });
});
