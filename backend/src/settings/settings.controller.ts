import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  AuthenticatedUserPayload,
  JwtAuthGuard,
} from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PERMISSIONS } from '../auth/permissions';
import { UpdateStoreSettingsDto } from './settings.dto';
import { SettingsService } from './settings.service';

type StaffRequest = Request & { user: AuthenticatedUserPayload };

// system_settings.manage is Super Admin only and can never be granted.
@Controller('admin/settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@RequirePermissions(PERMISSIONS.SYSTEM_SETTINGS_MANAGE)
export class SettingsAdminController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get() {
    return this.settings.getAdmin();
  }

  @Patch()
  update(@Req() req: StaffRequest, @Body() dto: UpdateStoreSettingsDto) {
    return this.settings.update(req.user.sub, dto, req.ip);
  }
}

/** Public, read-only store information for the storefront. */
@Controller('settings')
export class SettingsPublicController {
  constructor(private readonly settings: SettingsService) {}

  @Get('public')
  get() {
    return this.settings.getPublic();
  }
}
