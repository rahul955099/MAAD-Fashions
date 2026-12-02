import { getAllowedOrigins } from './cors-origins';

describe('getAllowedOrigins', () => {
  it('excludes development origins in production', () => {
    expect(
      getAllowedOrigins({
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://staging.example.test',
      }),
    ).toEqual([
      'https://maad-fashions.netlify.app',
      'https://staging.example.test',
    ]);
  });

  it('keeps localhost origins available outside production', () => {
    expect(
      getAllowedOrigins({
        NODE_ENV: 'development',
        FRONTEND_URL: 'http://localhost:5173',
      }),
    ).toEqual([
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:5175',
      'https://maad-fashions.netlify.app',
    ]);
  });
});
