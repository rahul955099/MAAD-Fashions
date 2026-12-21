// Shared by the DB suites: creates (or re-keys) the permanent test Super
// Admin the same way the owner does, through the real backend-only script and
// the one-time link, never by writing the role directly.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types';

const SCRIPT = path.join(__dirname, '../../scripts/bootstrap-super-admin.cjs');

/**
 * Runs the script with every e-mail setting removed, so nothing can ever be
 * sent from a test: the link is printed (local database only). Returns the
 * one-time token.
 */
export function requestSuperAdminSetup(email: string): string {
  const env: NodeJS.ProcessEnv = { ...process.env, MAIL_PROVIDER: 'disabled' };
  delete env.RESEND_API_KEY;
  delete env.MAIL_FROM;
  const output = execFileSync(process.execPath, [SCRIPT, '--email', email], {
    env,
    encoding: 'utf8',
  });
  const token = /\/admin\/super-admin-setup#token=([A-Za-z0-9_-]{43})/.exec(
    output,
  )?.[1];
  if (!token) {
    throw new Error('The Super Admin setup script printed no link.');
  }
  return token;
}

/** Requests a link and completes it with this password. */
export async function setUpSuperAdmin(
  server: App,
  email: string,
  password: string,
): Promise<void> {
  const token = requestSuperAdminSetup(email);
  const res = await request(server)
    .post('/auth/super-admin-setup/complete')
    .send({ token, password });
  if (res.status !== 200) {
    throw new Error(`Super Admin setup failed with HTTP ${res.status}.`);
  }
}
