import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';

import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { AuditService } from '../audit/audit.service';

describe('ProductsController', () => {
  let controller: ProductsController;

  beforeEach(async () => {
    const builder = Test.createTestingModule({
      controllers: [ProductsController],
      providers: [
        { provide: ProductsService, useValue: {} },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true });
    const module: TestingModule = await builder.compile();

    controller = module.get<ProductsController>(ProductsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('requires an admin JWT and role for every product write route', () => {
    const reflector = new Reflector();
    const guardedRoutes = [
      'findAllForAdmin',
      'uploadImage',
      'uploadVideo',
      'createStandaloneVideo',
      'create',
      'update',
      'removeStandaloneVideo',
      'remove',
    ] as const;

    for (const routeName of guardedRoutes) {
      const handler = ProductsController.prototype[routeName];
      expect(
        reflector.getAllAndOverride<string[]>(ROLES_KEY, [
          handler,
          ProductsController,
        ]),
      ).toEqual(['ADMIN']);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual(
        expect.arrayContaining([JwtAuthGuard, RolesGuard]),
      );
    }
  });
});
