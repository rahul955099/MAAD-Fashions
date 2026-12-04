import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

import type { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';

import { CustomOrdersService } from './custom-orders.service';
import { CreateCustomOrderDto } from './dto/create-custom-order.dto';
import { UpdateCustomOrderStatusDto } from './dto/update-custom-order-status.dto';

type AuthenticatedRequest = Request & {
  user?: {
    sub?: number;
  };
};

@Controller('custom-orders')
export class CustomOrdersController {
  constructor(private readonly customOrdersService: CustomOrdersService) {}

  // =========================
  // CUSTOMER - MY ORDERS
  // =========================
  @UseGuards(JwtAuthGuard)
  @Get('my-orders')
  async getMyCustomOrders(@Req() req: AuthenticatedRequest) {
    return this.customOrdersService.getMyCustomOrders(
      this.getAuthenticatedUserId(req),
    );
  }

  // =========================
  // CUSTOMER - CREATE ORDER
  // =========================
  @UseGuards(JwtAuthGuard)
  @Post()
  async createCustomOrder(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateCustomOrderDto,
  ) {
    return this.customOrdersService.createCustomOrder(
      this.getAuthenticatedUserId(req),
      body,
    );
  }

  // =========================
  // ADMIN - ALL CUSTOM ORDERS
  // =========================
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.ORDERS_VIEW)
  @Get()
  async getAllCustomOrders() {
    return this.customOrdersService.getAllCustomOrders();
  }

  // =========================
  // ADMIN - SINGLE ORDER
  // =========================
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.ORDERS_VIEW)
  @Get(':id')
  async getCustomOrder(@Param('id', ParseIntPipe) id: number) {
    return this.customOrdersService.getCustomOrder(id);
  }

  // =========================
  // ADMIN - UPDATE STATUS
  // =========================
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.ORDERS_MANAGE)
  @Patch(':id/status')
  async updateCustomOrderStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateCustomOrderStatusDto,
  ) {
    return this.customOrdersService.updateCustomOrderStatus(id, body.status, {
      actorId: this.getAuthenticatedUserId(req),
      ipAddress: req.ip,
    });
  }

  private getAuthenticatedUserId(req: AuthenticatedRequest): number {
    const userId = req.user?.sub;

    if (
      typeof userId !== 'number' ||
      !Number.isSafeInteger(userId) ||
      userId < 1
    ) {
      throw new UnauthorizedException('Please login first.');
    }

    return userId;
  }
}
