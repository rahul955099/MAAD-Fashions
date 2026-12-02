import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';

import { CustomersService } from './customers.service';
import type { CustomerListQuery } from './customers.service';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';

@Controller('customers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@RequirePermissions(PERMISSIONS.CUSTOMERS_VIEW)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  // ============================================================
  // GET ALL CUSTOMERS
  // ADMIN ONLY
  // ============================================================

  @Get()
  async getAllCustomers(@Query() query: CustomerListQuery) {
    return this.customersService.getAllCustomers(query);
  }

  // ============================================================
  // GET CUSTOMER BY ID
  // ADMIN ONLY
  // ============================================================

  @Get(':id')
  async getCustomerById(@Param('id', ParseIntPipe) id: number) {
    return this.customersService.getCustomerById(id);
  }
}
