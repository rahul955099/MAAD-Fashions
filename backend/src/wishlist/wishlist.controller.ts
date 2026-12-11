import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  authenticatedUserId,
  type AuthenticatedRequest,
} from '../common/authenticated-user';
import { AddWishlistItemDto, MergeWishlistDto } from './wishlist.dto';
import { WishlistService } from './wishlist.service';

@Controller('wishlist')
@UseGuards(JwtAuthGuard)
export class WishlistController {
  constructor(private readonly wishlist: WishlistService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return this.wishlist.list(authenticatedUserId(req));
  }

  @Post()
  @HttpCode(200)
  add(@Req() req: AuthenticatedRequest, @Body() dto: AddWishlistItemDto) {
    return this.wishlist.add(authenticatedUserId(req), dto.productId);
  }

  @Post('merge')
  @HttpCode(200)
  merge(@Req() req: AuthenticatedRequest, @Body() dto: MergeWishlistDto) {
    return this.wishlist.merge(authenticatedUserId(req), dto.productIds);
  }

  @Delete()
  clear(@Req() req: AuthenticatedRequest) {
    return this.wishlist.clear(authenticatedUserId(req));
  }

  @Delete(':productId')
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('productId', ParseIntPipe) productId: number,
  ) {
    return this.wishlist.remove(authenticatedUserId(req), productId);
  }
}
