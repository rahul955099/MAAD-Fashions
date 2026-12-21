import 'reflect-metadata';

import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { StallsController } from './stalls.controller';
import { StallsService } from './stalls.service';
import { AuditService } from '../audit/audit.service';

describe('StallsController authorization', () => {
  beforeEach(async () => {
    await Test.createTestingModule({
      controllers: [StallsController],
      providers: [
        { provide: StallsService, useValue: {} },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
  });

  it('keeps the active stall public and requires ADMIN for management', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        StallsController.prototype.getActiveStall,
      ),
    ).toBeUndefined();

    for (const handler of [
      StallsController.prototype.getAllStalls,
      StallsController.prototype.createStall,
      StallsController.prototype.updateStall,
      StallsController.prototype.deleteStall,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    }
  });
});
