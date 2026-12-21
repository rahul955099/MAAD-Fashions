import { getAllowedOrigins } from './cors-origins';

describe('getAllowedOrigins', () => {
  it('allows exactly the configured origins in production (apex and www)', () => {
    expect(
      getAllowedOrigins({
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://maadfashions.com/, https://www.maadfashions.com',
      }),
    ).toEqual(['https://maadfashions.com', 'https://www.maadfashions.com']);
  });

  it('no longer includes the unverified Netlify origin', () => {
    for (const NODE_ENV of ['production', 'development']) {
      expect(
        getAllowedOrigins({
          NODE_ENV,
          FRONTEND_URL: 'https://maadfashions.com',
        }),
      ).not.toContain('https://maad-fashions.netlify.app');
    }
  });

  it('excludes development origins in production', () => {
    expect(
      getAllowedOrigins({
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://staging.example.test',
      }),
    ).toEqual(['https://staging.example.test']);
  });

  it('keeps localhost origins available outside production', () => {
    expect(
      getAllowedOrigins({
        NODE_ENV: 'development',
        FRONTEND_URL: 'http://localhost:5173/',
      }),
    ).toEqual([
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:5175',
    ]);
  });

  it('never produces a wildcard', () => {
    expect(() =>
      getAllowedOrigins({ NODE_ENV: 'production', FRONTEND_URL: '*' }),
    ).toThrow();
  });

  it('refuses to run in production without a valid https origin', () => {
    expect(() => getAllowedOrigins({ NODE_ENV: 'production' })).toThrow(
      'FRONTEND_URL must list the storefront origin(s) in production.',
    );
    expect(() =>
      getAllowedOrigins({
        NODE_ENV: 'production',
        FRONTEND_URL: 'http://maadfashions.com',
      }),
    ).toThrow('must use https in production');
  });
});
