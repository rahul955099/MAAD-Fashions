import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  CompleteSuperAdminSetupDto,
  SuperAdminSetupTokenDto,
} from './dto/super-admin-setup.dto';
import { SuperAdminSetupService } from './super-admin-setup.service';

// Public and token-based: the owner may have no account yet. Rate limited;
// the token travels in the POST body only. Neither route can start a setup:
// requests are created only by the backend-only bootstrap script.
@Controller('auth/super-admin-setup')
@UseGuards(ThrottlerGuard)
export class SuperAdminSetupController {
  constructor(private readonly setup: SuperAdminSetupService) {}

  @Post('preview')
  @HttpCode(200)
  preview(@Body() dto: SuperAdminSetupTokenDto) {
    return this.setup.preview(dto.token);
  }

  @Post('complete')
  @HttpCode(200)
  complete(@Req() req: Request, @Body() dto: CompleteSuperAdminSetupDto) {
    return this.setup.complete(dto.token, dto.password, {
      confirmAccountConversion: dto.confirmAccountConversion,
      ipAddress: req.ip,
    });
  }
}
