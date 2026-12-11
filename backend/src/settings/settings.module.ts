import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  SettingsAdminController,
  SettingsPublicController,
} from './settings.controller';
import { SettingsService } from './settings.service';

// Checkout reads `acceptingOrders` itself inside the order transaction
// (OrdersService), so this module does not need to be exported.
@Module({
  imports: [AuthModule],
  controllers: [SettingsAdminController, SettingsPublicController],
  providers: [SettingsService],
})
export class SettingsModule {}
