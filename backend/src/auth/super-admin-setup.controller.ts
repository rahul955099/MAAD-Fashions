import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { ClaimSuperAdminDto } from './dto/super-admin-claim.dto';
import {
  CompleteSuperAdminSetupDto,
  SuperAdminSetupTokenDto,
} from './dto/super-admin-setup.dto';
import {
  JwtAuthGuard,
  type AuthenticatedUserPayload,
} from './guards/jwt-auth.guard';
import { SuperAdminSetupService } from './super-admin-setup.service';

type AuthenticatedRequest = Request & { user?: AuthenticatedUserPayload };

function signedInUserId(req: AuthenticatedRequest): number {
  const userId = req.user?.sub;
  if (!userId) {
    throw new UnauthorizedException('Please login first.');
  }
  return userId;
}

// preview/complete: public and token-based (the owner may have no account
// yet); the token travels in the POST body only.
// claim: only for the signed-in account the claim names.
// Every route is rate limited. None of them can start a setup: requests are
// created only by the backend-only bootstrap script.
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

  @Get('claim')
  @UseGuards(JwtAuthGuard)
  claimStatus(@Req() req: AuthenticatedRequest) {
    return this.setup.claimStatus(signedInUserId(req));
  }

  @Post('claim')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  claim(@Req() req: AuthenticatedRequest, @Body() dto: ClaimSuperAdminDto) {
    return this.setup.claim(
      signedInUserId(req),
      dto.currentPassword,
      dto.newPassword,
      {
        confirmAccountConversion: dto.confirmAccountConversion,
        ipAddress: req.ip,
      },
    );
  }
}
