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

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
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
  // NORMAL LOGIN
  // Customers + Admins
  // ==========================================

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    const user = await this.prisma.user.findUnique({
      where: {
        email: email.trim().toLowerCase(),
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      message: 'Login successful',
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    };
  }

  // ==========================================
  // ADMIN LOGIN
  // Only ADMIN users
  // ==========================================

  async adminLogin(loginDto: LoginDto) {
    const { email, password } = loginDto;

    const user = await this.prisma.user.findUnique({
      where: {
        email: email.trim().toLowerCase(),
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid admin email or password');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid admin email or password');
    }

    // IMPORTANT:
    // Only users with ADMIN role can use admin login
    if (user.role !== 'ADMIN') {
      throw new UnauthorizedException(
        'You do not have permission to access the admin panel',
      );
    }

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      message: 'Admin login successful',
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    };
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
        createdAt: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('User account is no longer available.');
    }

    return user;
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

  forgotPassword() {
    throw new ServiceUnavailableException(
      'Password reset delivery is not configured.',
    );
  }

  // ==========================================
  // RESET PASSWORD
  // ==========================================

  resetPassword() {
    throw new ServiceUnavailableException(
      'Password reset delivery is not configured.',
    );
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

    await this.prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        passwordHash,
      },
    });

    return {
      message: 'Password changed successfully',
    };
  }
}
