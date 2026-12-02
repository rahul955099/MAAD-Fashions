import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { effectivePermissions, type UserRoleName } from '../permissions';

export interface AuthenticatedUserPayload {
  sub: number;
  email: string;
  // Always the CURRENT role from the database, never the token's claim.
  role: UserRoleName;
  permissions: string[];
}

function readClaims(
  payload: unknown,
): { sub: number; tokenVersion: number } | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const claims = payload as Record<string, unknown>;
  if (
    !Number.isSafeInteger(claims.sub) ||
    (claims.sub as number) < 1 ||
    typeof claims.email !== 'string' ||
    claims.email.length === 0
  ) {
    return null;
  }
  const tokenVersion = claims.tv === undefined ? 0 : claims.tv;
  if (!Number.isSafeInteger(tokenVersion)) {
    return null;
  }
  return { sub: claims.sub as number, tokenVersion: tokenVersion as number };
}

/**
 * Verifies the JWT and then re-checks the account in the database on every
 * request, so suspensions, role changes and revoked sessions take effect
 * immediately instead of when the token expires.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUserPayload }>();

    const authHeader = request.headers.authorization;
    if (!authHeader) {
      throw new UnauthorizedException('Authorization token is required');
    }

    const bearerMatch = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    if (!bearerMatch) {
      throw new UnauthorizedException('Authorization must be: Bearer <token>');
    }

    let claims: { sub: number; tokenVersion: number } | null;
    try {
      claims = readClaims(
        await this.jwtService.verifyAsync<Record<string, unknown>>(
          bearerMatch[1],
        ),
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    if (!claims) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: claims.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        tokenVersion: true,
        permissions: true,
      },
    });

    if (!user || user.tokenVersion !== claims.tokenVersion) {
      throw new UnauthorizedException(
        'Your session has ended. Please sign in again.',
      );
    }
    if (!user.isActive) {
      throw new UnauthorizedException('This account has been suspended.');
    }

    request.user = {
      sub: user.id,
      email: user.email,
      role: user.role,
      permissions: effectivePermissions(user.role, user.permissions ?? []),
    };
    return true;
  }
}
