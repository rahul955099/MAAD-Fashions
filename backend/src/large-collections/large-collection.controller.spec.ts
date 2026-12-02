import 'reflect-metadata';

import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { LargeCollectionController } from './large-collection.controller';
import { LargeCollectionService } from './large-collection.service';

describe('LargeCollectionController authorization', () => {
  beforeEach(async () => {
    await Test.createTestingModule({
      controllers: [LargeCollectionController],
      providers: [{ provide: LargeCollectionService, useValue: {} }],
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
        LargeCollectionController.prototype.getActiveImages,
      ),
    ).toBeUndefined();

    for (const handler of [
      LargeCollectionController.prototype.getAllImages,
      LargeCollectionController.prototype.uploadImage,
      LargeCollectionController.prototype.createImage,
      LargeCollectionController.prototype.updateImage,
      LargeCollectionController.prototype.deleteImage,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    }
  });
});
