import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';

import {
  AuthenticatedUserPayload,
  JwtAuthGuard,
} from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { PERMISSIONS } from '../auth/permissions';

import { AdminService } from './admin.service';
import {
  AdminOverviewService,
  parseOverviewDays,
} from './admin-overview.service';
import type { RawQueryValue } from '../common/pagination';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly overviewService: AdminOverviewService,
  ) {}

  // ==========================================
  // ADMIN DASHBOARD
  // ==========================================

  @Get('dashboard')
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  async dashboard(
    @Req()
    req: {
      user: AuthenticatedUserPayload;
    },
  ) {
    const [name, stats] = await Promise.all([
      this.adminService.getAdminName(req.user.sub),
      this.adminService.getDashboardStats(),
    ]);

    return {
      success: true,

      message: 'Welcome to the MAAD Fashions admin dashboard',

      admin: {
        id: req.user.sub,
        name,
        email: req.user.email,
        role: req.user.role,
        permissions: req.user.permissions,
      },

      // Revenue is financial information: only for finance.view holders.
      stats: req.user.permissions.includes(PERMISSIONS.FINANCE_VIEW)
        ? stats
        : { ...stats, totalSales: null },
    };
  }

  // ==========================================
  // ADMIN OVERVIEW (permission-scoped sections)
  // ==========================================

  @Get('overview')
  @Roles('ADMIN')
  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  overview(
    @Req() req: { user: AuthenticatedUserPayload },
    @Query('days') days?: RawQueryValue,
  ) {
    return this.overviewService.getOverview(
      req.user.permissions,
      parseOverviewDays(days),
    );
  }
}
