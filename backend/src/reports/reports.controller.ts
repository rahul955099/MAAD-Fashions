import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  AuthenticatedUserPayload,
  JwtAuthGuard,
} from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PERMISSIONS } from '../auth/permissions';
import type { RawQueryValue } from '../common/pagination';
import { ReportsService } from './reports.service';

type StaffRequest = Request & { user: AuthenticatedUserPayload };

/**
 * reports.view opens the reports. Money values are computed and returned
 * only when the caller also holds finance.view (checked here, server side).
 */
@Controller('admin/reports')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@RequirePermissions(PERMISSIONS.REPORTS_VIEW)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  private canViewFinance(req: StaffRequest) {
    return req.user.permissions.includes(PERMISSIONS.FINANCE_VIEW);
  }

  @Get('overview')
  overview(
    @Req() req: StaffRequest,
    @Query('range') range?: RawQueryValue,
    @Query('from') from?: RawQueryValue,
    @Query('to') to?: RawQueryValue,
  ) {
    return this.reports.overview({ range, from, to }, this.canViewFinance(req));
  }

  @Get('export')
  async export(
    @Req() req: StaffRequest,
    @Res({ passthrough: true }) res: Response,
    @Query('dataset') dataset?: RawQueryValue,
    @Query('range') range?: RawQueryValue,
    @Query('from') from?: RawQueryValue,
    @Query('to') to?: RawQueryValue,
  ) {
    const { filename, csv } = await this.reports.exportCsv(
      { dataset, range, from, to },
      this.canViewFinance(req),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return csv;
  }
}
