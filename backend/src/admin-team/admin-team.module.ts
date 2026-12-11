import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  AdminTeamController,
  AuditLogController,
  InvitationAcceptanceController,
  LoginHistoryController,
} from './admin-team.controller';
import { AdminInvitationService } from './admin-invitation.service';
import { AdminTeamService } from './admin-team.service';

@Module({
  imports: [AuthModule],
  controllers: [
    AdminTeamController,
    AuditLogController,
    LoginHistoryController,
    InvitationAcceptanceController,
  ],
  providers: [AdminTeamService, AdminInvitationService],
})
export class AdminTeamModule {}
