import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';

import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { Prisma } from '../generated/prisma/client';
import { effectivePermissions, isStaffRole } from './permissions';
import { hashSetupToken } from './setup-token';
import { MailService, frontendBaseUrl } from '../mail/mail.service';
import { randomBytes } from 'node:crypto';

/**
 * How long a sign-in lasts (approved by the owner on 2026-12-04): staff
 * accounts 12 hours, customers 7 days. Decided by the account's role, not
 * by which login page was used.
 */
export const STAFF_SESSION_LIFETIME = '12h';
export const CUSTOMER_SESSION_LIFETIME = '7d';

export function sessionLifetime(role: unknown) {
  return isStaffRole(role) ? STAFF_SESSION_LIFETIME : CUSTOMER_SESSION_LIFETIME;
}

const RESET_TOKEN_MINUTES = 30;
const RESET_REQUEST_MESSAGE =
  'If an account exists with this email, password reset instructions have been sent.';

export type LoginMeta = { ipAddress?: string; userAgent?: string };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly mail: MailService,
  ) {}

  // ==========================================
  // REGISTER
  // ==========================================

  async register(registerDto: RegisterDto) {
    const { name, email, password, phone } = registerDto;
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await this.prisma.user
      .create({
        data: {
          name: name.trim(),
          email: normalizedEmail,
          phone: phone?.trim() || null,
          passwordHash,
          role: 'CUSTOMER',
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          createdAt: true,
        },
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException('Email is already registered');
        }

        throw error;
      });

    return {
      message: 'Customer registered successfully',
      user,
    };
  }

  // ==========================================
  // LOGIN (customers) / ADMIN LOGIN (staff only)
  // Suspended accounts are refused, every attempt is recorded (without
  // passwords) and the token carries the account's tokenVersion so that
  // suspensions and role changes end existing sessions.
  // ==========================================

  async login(loginDto: LoginDto, meta: LoginMeta = {}) {
    return this.authenticate(loginDto, meta, false);
  }

  async adminLogin(loginDto: LoginDto, meta: LoginMeta = {}) {
    return this.authenticate(loginDto, meta, true);
  }

  private async authenticate(
    loginDto: LoginDto,
    meta: LoginMeta,
    staffOnly: boolean,
  ) {
    const email = loginDto.email.trim().toLowerCase();
    const invalid = staffOnly
      ? 'Invalid admin email or password'
      : 'Invalid email or password';

    const user = await this.prisma.user.findUnique({ where: { email } });
    const passwordMatches = user
      ? await bcrypt.compare(loginDto.password, user.passwordHash)
      : false;

    const fail = async (reason: string, message: string) => {
      await this.recordLogin(user?.id ?? null, email, false, reason, meta);
      throw new UnauthorizedException(message);
    };

    if (!user || !passwordMatches) {
      return fail('invalid_credentials', invalid);
    }
    if (!user.isActive) {
      return fail('suspended', 'This account has been suspended.');
    }
    if (staffOnly && !isStaffRole(user.role)) {
      return fail(
        'not_staff',
        'You do not have permission to access the admin panel',
      );
    }

    const accessToken = await this.signSession(user);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await this.recordLogin(user.id, email, true, null, meta);

    return {
      message: staffOnly ? 'Admin login successful' : 'Login successful',
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        permissions: effectivePermissions(user.role, user.permissions ?? []),
      },
    };
  }

  private async recordLogin(
    userId: number | null,
    email: string,
    success: boolean,
    reason: string | null,
    meta: LoginMeta,
  ) {
    try {
      await this.prisma.loginEvent.create({
        data: {
          userId,
          email: email.slice(0, 254),
          success,
          reason,
          ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
          userAgent: meta.userAgent?.slice(0, 300) ?? null,
        },
      });
    } catch {
      // Login history must never block authentication.
    }
  }

  async getCurrentUser(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        permissions: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User account is no longer available.');
    }

    return {
      ...user,
      permissions: effectivePermissions(user.role, user.permissions ?? []),
    };
  }

  // ==========================================
  // ACCOUNT SETUP / TEAM INVITATION
  // One-time token (only its SHA-256 hash is stored) lets an invited team
  // member or the bootstrapped Super Admin set their own password.
  // ==========================================

  async completeAccountSetup(
    token: string,
    password: string,
    meta: { ipAddress?: string } = {},
  ) {
    const tokenHash = hashSetupToken(token);
    // Setup links are only issued to team accounts (invitation or the
    // bootstrapped Super Admin); a customer account never completes setup.
    const user = await this.prisma.user.findFirst({
      where: {
        resetPasswordToken: tokenHash,
        resetPasswordExpires: { gt: new Date() },
        role: { not: 'CUSTOMER' },
      },
      select: { id: true, email: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new BadRequestException(
        'This setup link is invalid or has expired. Ask the Super Admin for a new one.',
      );
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(password, 12),
        resetPasswordToken: null,
        resetPasswordExpires: null,
        // A new password also cancels any pending "forgot password" link.
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        tokenVersion: { increment: 1 },
      },
    });
    await this.prisma.adminActivityLog.create({
      data: {
        actorId: user.id,
        action: 'ACCOUNT_SETUP_COMPLETED',
        targetType: 'User',
        targetId: String(user.id),
        ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
      },
    });

    return {
      message: 'Your password has been set. You can now sign in.',
      email: user.email,
      role: user.role,
    };
  }

  // ==========================================
  // UPDATE PROFILE (name / phone only)
  // ==========================================

  async updateProfile(
    userId: number,
    changes: { name?: string; phone?: string },
  ) {
    const data: { name?: string; phone?: string | null } = {};

    if (changes.name !== undefined) {
      const name = changes.name.trim();
      if (!name || name.length > 100) {
        throw new BadRequestException('Name must be 1 to 100 characters.');
      }
      data.name = name;
    }

    if (changes.phone !== undefined) {
      data.phone = changes.phone.trim() || null;
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Provide a name or phone to update.');
    }

    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!existing) {
      throw new UnauthorizedException('User account is no longer available.');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    });
  }

  // ==========================================
  // FORGOT PASSWORD
  // ==========================================

  // A one-time token (only its SHA-256 hash is stored) valid for 30 minutes
  // is e-mailed as a link. The answer is identical whether or not the
  // account exists, and the e-mail is sent in the background so response
  // time does not reveal it either.
  async forgotPassword(email: string) {
    if (!this.mail.isConfigured()) {
      throw new ServiceUnavailableException(
        'Password reset delivery is not configured.',
      );
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, name: true, email: true, isActive: true },
    });

    if (user && user.isActive) {
      const token = randomBytes(32).toString('hex');
      await this.prisma.user.update({
        where: { id: user.id },
        // Own columns: a reset request never replaces a pending
        // invitation, and a reset link never works as a setup link.
        data: {
          passwordResetTokenHash: hashSetupToken(token),
          passwordResetExpiresAt: new Date(
            Date.now() + RESET_TOKEN_MINUTES * 60_000,
          ),
        },
      });

      // Token in the fragment: never sent to servers or written to access logs.
      const link = `${frontendBaseUrl()}/reset-password#token=${token}`;
      void this.mail.send({
        to: user.email,
        subject: 'Reset your MAAD Fashions password',
        text: [
          `Hello ${user.name},`,
          '',
          'We received a request to reset the password for your MAAD Fashions account.',
          `Open this link within ${RESET_TOKEN_MINUTES} minutes to choose a new password:`,
          link,
          '',
          'If you did not ask for this, you can ignore this e-mail. Your password stays the same.',
        ].join('\n'),
      });
    }

    return { message: RESET_REQUEST_MESSAGE };
  }

  // ==========================================
  // RESET PASSWORD
  // ==========================================

  // Sets the new password, consumes the token and ends every existing
  // session (tokenVersion), so a stolen session cannot outlive the reset.
  async resetPassword(token: string, newPassword: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        passwordResetTokenHash: hashSetupToken(token),
        passwordResetExpiresAt: { gt: new Date() },
      },
      select: { id: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new BadRequestException(
        'This reset link is invalid or has expired. Please request a new one.',
      );
    }

    // Conditional update: a token can be used once even if two requests race.
    const result = await this.prisma.user.updateMany({
      where: {
        id: user.id,
        passwordResetTokenHash: hashSetupToken(token),
        passwordResetExpiresAt: { gt: new Date() },
      },
      data: {
        passwordHash: await bcrypt.hash(newPassword, 12),
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        tokenVersion: { increment: 1 },
      },
    });
    if (result.count !== 1) {
      throw new BadRequestException(
        'This reset link is invalid or has expired. Please request a new one.',
      );
    }

    return { message: 'Your password has been reset. You can now sign in.' };
  }

  // ==========================================
  // CHANGE PASSWORD
  // ==========================================

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('User account is no longer available.');
    }

    const passwordMatches = await bcrypt.compare(
      currentPassword,
      user.passwordHash,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (
      !newPassword ||
      newPassword.length < 8 ||
      newPassword.length > 72 ||
      !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/.test(newPassword)
    ) {
      throw new BadRequestException(
        'New password must be 8 to 72 characters and include uppercase, lowercase, and numeric characters.',
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    // Ends every other session; this one continues with the new token.
    const updated = await this.prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        passwordHash,
        // Any pending "forgot password" link stops working.
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        tokenVersion: { increment: 1 },
      },
      select: { id: true, email: true, role: true, tokenVersion: true },
    });

    const accessToken = await this.signSession(updated);

    return {
      message: 'Password changed successfully',
      accessToken,
    };
  }
  // ==========================================
  // LOGOUT
  // Staff: ends the sign-in on every device (token version). Customers:
  // nothing changes on the server; the app forgets the sign-in locally.
  // ==========================================
  async logout(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) {
      throw new UnauthorizedException('Please login first.');
    }

    if (!isStaffRole(user.role)) {
      return { message: 'Signed out.', allDevices: false };
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });

    return { message: 'Signed out on all devices.', allDevices: true };
  }

  private signSession(user: {
    id: number;
    email: string;
    role: unknown;
    tokenVersion: number;
  }) {
    return this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        tv: user.tokenVersion,
      },
      { expiresIn: sessionLifetime(user.role) },
    );
  }
}
