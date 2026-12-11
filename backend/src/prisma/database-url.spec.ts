import { assertSafeDatabaseUrl } from './database-url';

// Fake URL. Never a real host or password.
const BASE = 'postgresql://app:fake-db-pass@db.host.example:5432/maad';

describe('assertSafeDatabaseUrl (production TLS guard)', () => {
  it.each([
    ['no sslmode (private network URL)', BASE],
    ['sslmode=verify-full', `${BASE}?sslmode=verify-full`],
    ['sslmode=require (pg 8 verifies it fully)', `${BASE}?sslmode=require`],
    [
      'a private CA file',
      `${BASE}?sslmode=verify-full&sslrootcert=/etc/secrets/db-ca.pem`,
    ],
    [
      'libpq mode with a CA file',
      `${BASE}?uselibpqcompat=true&sslmode=verify-ca&sslrootcert=/etc/secrets/db-ca.pem`,
    ],
  ])('accepts %s', (_, url) => {
    expect(() => assertSafeDatabaseUrl(url, 'production')).not.toThrow();
  });

  it.each([
    ['sslmode=no-verify', `${BASE}?sslmode=no-verify`],
    ['libpq require without CA', `${BASE}?uselibpqcompat=true&sslmode=require`],
    ['libpq prefer without CA', `${BASE}?uselibpqcompat=true&sslmode=prefer`],
    [
      'sslaccept=accept_invalid_certs',
      `${BASE}?sslaccept=accept_invalid_certs`,
    ],
  ])('refuses %s without echoing the URL', (_, url) => {
    let message = '';
    try {
      assertSafeDatabaseUrl(url, 'production');
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe('');
    expect(message).not.toMatch(/fake-db-pass|db\.host|app:/);
  });

  it('refuses an unparseable URL in production without echoing it', () => {
    expect(() =>
      assertSafeDatabaseUrl('fake-db-pass not a url', 'production'),
    ).toThrow(/^DATABASE_URL is not a valid URL\.$/);
  });

  it('does not restrict development or test databases', () => {
    expect(() =>
      assertSafeDatabaseUrl(`${BASE}?sslmode=no-verify`, 'development'),
    ).not.toThrow();
    expect(() => assertSafeDatabaseUrl('x', 'test')).not.toThrow();
  });
});
