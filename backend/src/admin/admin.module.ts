import { Module } from '@nestjs/common';

import { AdminController } from './admin.controller';
import { AuthModule } from '../auth/auth.module';
import { AdminService } from './admin.service';
import { AdminOverviewService } from './admin-overview.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminController],
  providers: [AdminService, AdminOverviewService],
})
export class AdminModule {}
