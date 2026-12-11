import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';

import type { Request } from 'express';

import { OrdersService } from './orders.service';
import type { OrderListQuery } from './orders.service';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';
import { CreateOrderDto, QuoteOrderDto } from './dto/create-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';

type AuthenticatedRequest = Request & {
  user?: {
    sub?: number;
  };
};

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  // ============================================================
  // CUSTOMER - CREATE ORDER
  // ============================================================

  @UseGuards(JwtAuthGuard)
  @Post()
  async createOrder(
    @Req() req: AuthenticatedRequest,
    @Body() data: CreateOrderDto,
  ) {
    return this.ordersService.createOrder(
      this.getAuthenticatedUserId(req),
      data,
    );
  }

  // ============================================================
  // PUBLIC - PRICE A CART ON THE SERVER (creates nothing)
  // Returns database prices, line totals and stock availability so the
  // cart and checkout never rely on client-side prices.
  // ============================================================
  @Post('quote')
  @HttpCode(200)
  async quoteOrder(@Body() data: QuoteOrderDto) {
    return this.ordersService.quoteOrder(data.items);
  }

  // ============================================================
  // CUSTOMER - CANCEL OWN ORDER (only while PENDING or CONFIRMED)
  // ============================================================
  @UseGuards(JwtAuthGuard)
  @Patch('my-orders/:id/cancel')
  async cancelMyOrder(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.cancelMyOrder(
      this.getAuthenticatedUserId(req),
      id,
    );
  }

  // ============================================================
  // ADMIN - GET ALL ORDERS
  // Used by Admin Orders page
  // ============================================================

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.ORDERS_VIEW)
  @Get()
  async getAllOrders(@Query() query: OrderListQuery) {
    return this.ordersService.getAllOrders(query);
  }

  // ============================================================
  // CUSTOMER - GET LOGGED-IN CUSTOMER ORDERS
  // ============================================================

  @UseGuards(JwtAuthGuard)
  @Get('my-orders')
  async getMyOrders(@Req() req: AuthenticatedRequest) {
    return this.ordersService.getMyOrders(this.getAuthenticatedUserId(req));
  }

  // ============================================================
  // ADMIN - UPDATE ORDER STATUS
  // Used by Admin Orders page
  // ============================================================

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.ORDERS_MANAGE)
  @Patch(':id/status')
  async updateOrderStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateOrderStatus(id, body.status, {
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
