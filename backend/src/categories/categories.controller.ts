import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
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
import { UpdateCategoryDto } from './categories.dto';
import { CategoriesService } from './categories.service';

type StaffRequest = Request & { user: AuthenticatedUserPayload };

@Controller('admin/categories')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
export class CategoriesAdminController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  list(
    @Query('page') page?: RawQueryValue,
    @Query('limit') limit?: RawQueryValue,
    @Query('search') search?: RawQueryValue,
    @Query('status') status?: RawQueryValue,
    @Query('sort') sort?: RawQueryValue,
  ) {
    return this.categories.list({ page, limit, search, status, sort });
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.categories.get(id);
  }

  @Patch(':id')
  update(
    @Req() req: StaffRequest,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categories.update(req.user.sub, id, dto, req.ip);
  }
}

/** Public, read-only: active categories for storefront navigation. */
@Controller('categories')
export class CategoriesPublicController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  list() {
    return this.categories.publicList();
  }
}
