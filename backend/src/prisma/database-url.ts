/**
 * Production guard for DATABASE_URL TLS settings.
 *
 * With pg 8.x, `sslmode=require` / `prefer` / `verify-ca` are treated as
 * `verify-full`: the server certificate and host name ARE checked. Prisma's
 * migration engine follows libpq instead, where `require` encrypts without
 * checking. So migrations can succeed while the app refuses the same URL
 * (for example a provider with a private certificate authority). The fix is
 * the provider's CA file (`sslrootcert=...`), never turning verification off.
 *
 * In production this refuses the URL options that switch certificate
 * verification off. It does not require TLS: a provider's private-network
 * URL (no sslmode) is allowed. Error messages never include the URL.
 */
const UNVERIFIED_LIBPQ_MODES = new Set(['prefer', 'require', 'verify-ca']);

export function assertSafeDatabaseUrl(
  connectionString: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): void {
  if (nodeEnv !== 'production') return;

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL.');
  }

  const params = url.searchParams;
  const sslmode = (params.get('sslmode') ?? '').toLowerCase();

  if (sslmode === 'no-verify') {
    throw new Error(
      'DATABASE_URL uses sslmode=no-verify, which turns off certificate checks. Use sslmode=verify-full (with sslrootcert for a private CA).',
    );
  }

  if (
    (params.get('uselibpqcompat') ?? '').toLowerCase() === 'true' &&
    UNVERIFIED_LIBPQ_MODES.has(sslmode) &&
    !params.get('sslrootcert')
  ) {
    throw new Error(
      `DATABASE_URL uses uselibpqcompat=true with sslmode=${sslmode}, which does not check the server certificate. Use sslmode=verify-full.`,
    );
  }

  if (
    (params.get('sslaccept') ?? '').toLowerCase() === 'accept_invalid_certs'
  ) {
    throw new Error(
      'DATABASE_URL uses sslaccept=accept_invalid_certs, which turns off certificate checks.',
    );
  }
}
