import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

export type AuthenticatedRequest = Request & { user?: { sub?: number } };

/** The signed-in user's id, set by JwtAuthGuard. Never taken from the body. */
export function authenticatedUserId(req: AuthenticatedRequest): number {
  const userId = req.user?.sub;
  if (
    typeof userId !== 'number' ||
    !Number.isSafeInteger(userId) ||
    userId < 1
  ) {
    throw new UnauthorizedException('Please login first.');
  }
  return userId;
}
