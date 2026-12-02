import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  AdminTeamController,
  AuditLogController,
} from './admin-team.controller';
import { AdminTeamService } from './admin-team.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminTeamController, AuditLogController],
  providers: [AdminTeamService],
})
export class AdminTeamModule {}
