import { createHash, randomBytes } from 'node:crypto';

/** One-time account setup / invitation token. Only the hash is stored. */
export function generateSetupToken(validForMinutes: number) {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    tokenHash: hashSetupToken(token),
    expiresAt: new Date(Date.now() + validForMinutes * 60_000),
  };
}

export function hashSetupToken(token: string): string {
  return createHash('sha256').update(String(token)).digest('hex');
}
