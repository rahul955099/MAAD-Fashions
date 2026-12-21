import 'reflect-metadata';

import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { CarouselController } from './carousel.controller';
import { CarouselService } from './carousel.service';
import { AuditService } from '../audit/audit.service';

describe('CarouselController authorization', () => {
  beforeEach(async () => {
    await Test.createTestingModule({
      controllers: [CarouselController],
      providers: [
        { provide: CarouselService, useValue: {} },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
  });

  it('keeps the active feed public and protects administrative operations', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        CarouselController.prototype.getActiveImages,
      ),
    ).toBeUndefined();

    for (const handler of [
      CarouselController.prototype.getAllImages,
      CarouselController.prototype.uploadImage,
      CarouselController.prototype.createImage,
      CarouselController.prototype.updateImage,
      CarouselController.prototype.deleteImage,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    }
  });
});
