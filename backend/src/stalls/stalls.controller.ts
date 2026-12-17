import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { StallsService } from './stalls.service';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';
import { CreateStallDto } from './dto/create-stall.dto';
import { UpdateStallDto } from './dto/update-stall.dto';
import { Audited } from '../audit/audited.decorator';

@Controller('stalls')
export class StallsController {
  constructor(private readonly stallsService: StallsService) {}

  // --------------------------------------------------
  // PUBLIC
  // Home page uses this
  // --------------------------------------------------

  @Get('active')
  async getActiveStall() {
    return this.stallsService.getActiveStall();
  }

  // --------------------------------------------------
  // ADMIN / OWNER
  // --------------------------------------------------

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Get()
  async getAllStalls() {
    return this.stallsService.getAllStalls();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Post()
  @Audited('STALL_CREATED', 'Stall')
  async createStall(@Body() body: CreateStallDto) {
    return this.stallsService.createStall(body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Patch(':id')
  @Audited('STALL_UPDATED', 'Stall')
  async updateStall(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateStallDto,
  ) {
    return this.stallsService.updateStall(id, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.CONTENT_MANAGE)
  @Delete(':id')
  @Audited('STALL_DELETED', 'Stall')
  async deleteStall(@Param('id', ParseIntPipe) id: number) {
    return this.stallsService.deleteStall(id);
  }
}
