import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

export interface AuthenticatedUserPayload {
  sub: number;
  email: string;
  role: 'CUSTOMER' | 'ADMIN';
}

function isAuthenticatedUserPayload(
  payload: unknown,
): payload is AuthenticatedUserPayload {
  if (!payload || typeof payload !== 'object') {
    return false;
  }

  const claims = payload as Record<string, unknown>;

  return (
    Number.isSafeInteger(claims.sub) &&
    (claims.sub as number) > 0 &&
    typeof claims.email === 'string' &&
    claims.email.length > 0 &&
    (claims.role === 'CUSTOMER' || claims.role === 'ADMIN')
  );
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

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

    try {
      const payload =
        await this.jwtService.verifyAsync<Record<string, unknown>>(
          bearerMatch[1],
        );

      if (!isAuthenticatedUserPayload(payload)) {
        throw new UnauthorizedException('Invalid or expired token');
      }

      request.user = payload;

      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
