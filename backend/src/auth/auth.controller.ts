import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CompleteSetupDto } from './dto/complete-setup.dto';

function loginMeta(req: Request) {
  const userAgent = req.headers['user-agent'];
  return {
    ipAddress: req.ip,
    userAgent: typeof userAgent === 'string' ? userAgent : undefined,
  };
}

type AuthenticatedRequest = Request & {
  user?: {
    sub: number;
  };
};

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // ==========================================
  // REGISTER
  // ==========================================

  @Post('register')
  @UseGuards(ThrottlerGuard)
  register(@Body() registerDto: RegisterDto) {
    return this.authService.register(registerDto);
  }

  // ==========================================
  // LOGIN
  // ==========================================

  @Post('login')
  @UseGuards(ThrottlerGuard)
  login(@Body() loginDto: LoginDto, @Req() req: Request) {
    return this.authService.login(loginDto, loginMeta(req));
  }

  @Post('admin-login')
  @UseGuards(ThrottlerGuard)
  adminLogin(@Body() loginDto: LoginDto, @Req() req: Request) {
    return this.authService.adminLogin(loginDto, loginMeta(req));
  }

  // One-time account setup for invited team members and the bootstrapped
  // Super Admin (token from the invitation / bootstrap link).
  @Post('complete-setup')
  @UseGuards(ThrottlerGuard)
  completeSetup(@Body() dto: CompleteSetupDto, @Req() req: Request) {
    return this.authService.completeAccountSetup(dto.token, dto.password, {
      ipAddress: loginMeta(req).ipAddress,
    });
  }
  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    const userId = req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException('Please login first.');
    }

    return this.authService.changePassword(
      userId,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  // Staff: signs out every device. Customers: nothing to revoke server-side.
  @Post('logout')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  logout(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException('Please login first.');
    }

    return this.authService.logout(userId);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  getCurrentUser(@Req() req: AuthenticatedRequest) {
    const userId = req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException('Please login first.');
    }

    return this.authService.getCurrentUser(userId);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  updateProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    const userId = req.user?.sub;

    if (!userId) {
      throw new UnauthorizedException('Please login first.');
    }

    return this.authService.updateProfile(userId, dto);
  }

  // ==========================================
  // FORGOT PASSWORD
  // ==========================================

  @Post('forgot-password')
  @UseGuards(ThrottlerGuard)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  // ==========================================
  // RESET PASSWORD
  // ==========================================

  @Post('reset-password')
  @UseGuards(ThrottlerGuard)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }
}
