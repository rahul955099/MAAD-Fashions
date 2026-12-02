import 'reflect-metadata';

import { GUARDS_METADATA } from '@nestjs/common/constants';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { CustomersController } from './customers.controller';

describe('CustomersController authorization', () => {
  it('restricts customer-directory routes to administrators', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, CustomersController)).toEqual([
      JwtAuthGuard,
      RolesGuard,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, CustomersController)).toEqual([
      'ADMIN',
    ]);
  });
});
