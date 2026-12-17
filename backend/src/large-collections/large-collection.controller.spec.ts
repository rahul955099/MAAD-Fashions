import 'reflect-metadata';

import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { LargeCollectionController } from './large-collection.controller';
import { LargeCollectionService } from './large-collection.service';
import { AuditService } from '../audit/audit.service';
import { AUDITED_KEY } from '../audit/audited.decorator';

/** A route handler as a metadata target, without detaching the method. */
function handler(target: { prototype: object }, name: string): object {
  return Object.getOwnPropertyDescriptor(target.prototype, name)
    ?.value as object;
}

describe('LargeCollectionController authorization', () => {
  beforeEach(async () => {
    await Test.createTestingModule({
      controllers: [LargeCollectionController],
      providers: [
        { provide: LargeCollectionService, useValue: {} },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
  });

  it('records every content write in the audit log', () => {
    const audited = (name: 'createImage' | 'updateImage' | 'deleteImage') =>
      Reflect.getMetadata(
        AUDITED_KEY,
        handler(LargeCollectionController, name),
      ) as { action: string } | undefined;
    expect(audited('createImage')?.action).toBe(
      'LARGE_COLLECTION_IMAGE_CREATED',
    );
    expect(audited('updateImage')?.action).toBe(
      'LARGE_COLLECTION_IMAGE_UPDATED',
    );
    expect(audited('deleteImage')?.action).toBe(
      'LARGE_COLLECTION_IMAGE_DELETED',
    );
  });

  it('keeps the active feed public and protects administrative operations', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        handler(LargeCollectionController, 'getActiveImages'),
      ),
    ).toBeUndefined();

    for (const route of [
      handler(LargeCollectionController, 'getAllImages'),
      handler(LargeCollectionController, 'uploadImage'),
      handler(LargeCollectionController, 'createImage'),
      handler(LargeCollectionController, 'updateImage'),
      handler(LargeCollectionController, 'deleteImage'),
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, route)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, route)).toEqual(['ADMIN']);
    }
  });
});
