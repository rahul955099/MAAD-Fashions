import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  AuthenticatedUserPayload,
  JwtAuthGuard,
} from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PERMISSIONS } from '../auth/permissions';
import type { RawQueryValue } from '../common/pagination';
import { LowStockThresholdDto, StockAdjustmentDto } from './inventory.dto';
import { InventoryService } from './inventory.service';

type StaffRequest = Request & { user: AuthenticatedUserPayload };

@Controller('admin/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@RequirePermissions(PERMISSIONS.INVENTORY_MANAGE)
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  list(
    @Query('page') page?: RawQueryValue,
    @Query('limit') limit?: RawQueryValue,
    @Query('search') search?: RawQueryValue,
    @Query('category') category?: RawQueryValue,
    @Query('status') status?: RawQueryValue,
    @Query('active') active?: RawQueryValue,
    @Query('sort') sort?: RawQueryValue,
  ) {
    return this.inventory.list({
      page,
      limit,
      search,
      category,
      status,
      active,
      sort,
    });
  }

  @Get('summary')
  summary() {
    return this.inventory.summary();
  }

  @Get(':productId')
  product(@Param('productId') productId: string) {
    return this.inventory.getProduct(productId);
  }

  @Get(':productId/movements')
  movements(
    @Param('productId') productId: string,
    @Query('page') page?: RawQueryValue,
    @Query('limit') limit?: RawQueryValue,
    @Query('type') type?: RawQueryValue,
  ) {
    return this.inventory.movements(productId, { page, limit, type });
  }

  @Post(':productId/adjustments')
  adjust(
    @Req() req: StaffRequest,
    @Param('productId') productId: string,
    @Body() dto: StockAdjustmentDto,
  ) {
    return this.inventory.adjust(req.user.sub, productId, dto, req.ip);
  }

  @Patch(':productId/threshold')
  threshold(
    @Req() req: StaffRequest,
    @Param('productId') productId: string,
    @Body() dto: LowStockThresholdDto,
  ) {
    return this.inventory.updateThreshold(
      req.user.sub,
      productId,
      dto.lowStockThreshold,
      req.ip,
    );
  }
}
