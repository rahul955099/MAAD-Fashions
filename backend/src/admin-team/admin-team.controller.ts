import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import {
  AuthenticatedUserPayload,
  JwtAuthGuard,
} from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PERMISSIONS } from '../auth/permissions';
import type { RawQueryValue } from '../common/pagination';
import { InviteTeamMemberDto, UpdateTeamMemberDto } from './admin-team.dto';
import { AdminTeamService } from './admin-team.service';

type StaffRequest = Request & { user: AuthenticatedUserPayload };

// TEAM_MANAGE is held only by SUPER_ADMIN and can never be granted.
@Controller('admin/team')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@RequirePermissions(PERMISSIONS.TEAM_MANAGE)
export class AdminTeamController {
  constructor(private readonly team: AdminTeamService) {}

  @Get('meta')
  meta() {
    return this.team.meta();
  }

  @Get()
  list() {
    return this.team.list();
  }

  @Post('invite')
  invite(@Req() req: StaffRequest, @Body() dto: InviteTeamMemberDto) {
    return this.team.invite(req.user.sub, dto, req.ip);
  }

  @Post(':id/reinvite')
  reinvite(@Req() req: StaffRequest, @Param('id', ParseIntPipe) id: number) {
    return this.team.reissueInvite(req.user.sub, id, req.ip);
  }

  @Patch(':id')
  update(
    @Req() req: StaffRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTeamMemberDto,
  ) {
    return this.team.update(req.user.sub, id, dto, req.ip);
  }

  @Post(':id/suspend')
  suspend(@Req() req: StaffRequest, @Param('id', ParseIntPipe) id: number) {
    return this.team.setActive(req.user.sub, id, false, req.ip);
  }

  @Post(':id/reactivate')
  reactivate(@Req() req: StaffRequest, @Param('id', ParseIntPipe) id: number) {
    return this.team.setActive(req.user.sub, id, true, req.ip);
  }

  @Delete(':id')
  remove(@Req() req: StaffRequest, @Param('id', ParseIntPipe) id: number) {
    return this.team.removeAccess(req.user.sub, id, req.ip);
  }

  @Get(':id/activity')
  activity(@Param('id', ParseIntPipe) id: number) {
    return this.team.activity(id);
  }
}

// Full audit log: Super Admin only (AUDIT_VIEW cannot be granted).
@Controller('admin/audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@RequirePermissions(PERMISSIONS.AUDIT_VIEW)
export class AuditLogController {
  constructor(private readonly audit: AuditService) {}

  // Read-only: there are deliberately no update or delete routes.
  @Get('filters')
  filters() {
    return this.audit.filterOptions();
  }

  @Get()
  list(
    @Query('page') page?: RawQueryValue,
    @Query('limit') limit?: RawQueryValue,
    @Query('actorId') actorId?: RawQueryValue,
    @Query('action') action?: RawQueryValue,
    @Query('targetType') targetType?: RawQueryValue,
    @Query('search') search?: RawQueryValue,
    @Query('from') from?: RawQueryValue,
    @Query('to') to?: RawQueryValue,
  ) {
    return this.audit.list({
      page,
      limit,
      actorId,
      action,
      targetType,
      search,
      from,
      to,
    });
  }
}

// Login history (staff and customers): Super Admin only, read-only.
@Controller('admin/login-history')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@RequirePermissions(PERMISSIONS.AUDIT_VIEW)
export class LoginHistoryController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(
    @Query('page') page?: RawQueryValue,
    @Query('limit') limit?: RawQueryValue,
    @Query('userId') userId?: RawQueryValue,
    @Query('success') success?: RawQueryValue,
    @Query('search') search?: RawQueryValue,
    @Query('from') from?: RawQueryValue,
    @Query('to') to?: RawQueryValue,
  ) {
    return this.audit.listLogins({
      page,
      limit,
      userId,
      success,
      search,
      from,
      to,
    });
  }
}
