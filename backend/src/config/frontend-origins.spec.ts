import {
  canonicalFrontendUrl,
  frontendOrigins,
  parseFrontendOrigins,
} from './frontend-origins';

const APEX = 'https://maadfashions.com';
const WWW = 'https://www.maadfashions.com';

describe('parseFrontendOrigins', () => {
  it('splits, trims, drops trailing slashes, blanks and duplicates, keeps order', () => {
    expect(
      parseFrontendOrigins(` ${APEX}/ ,${WWW}//, ,${APEX},${WWW}/`),
    ).toEqual([APEX, WWW]);
  });

  it('returns an empty list for an unset or empty value', () => {
    expect(parseFrontendOrigins(undefined)).toEqual([]);
    expect(parseFrontendOrigins(' , ')).toEqual([]);
  });
});

describe('frontendOrigins', () => {
  it('accepts the production apex and www origins, apex first', () => {
    expect(
      frontendOrigins({
        NODE_ENV: 'production',
        FRONTEND_URL: `${APEX},${WWW}`,
      }),
    ).toEqual([APEX, WWW]);
  });

  it('accepts local http origins outside production (trailing slash allowed)', () => {
    expect(
      frontendOrigins({
        NODE_ENV: 'development',
        FRONTEND_URL: 'http://localhost:5173/',
      }),
    ).toEqual(['http://localhost:5173']);
  });

  it.each([
    ['maadfashions.com', 'not a valid URL'],
    ['*', 'not a valid URL'],
    ['https://*.maadfashions.com', 'lowercase origins without a path'],
    ['https://maadfashions.com/shop', 'lowercase origins without a path'],
    ['https://maadfashions.com?x=1', 'lowercase origins without a path'],
    ['https://maadfashions.com#top', 'lowercase origins without a path'],
    ['https://MAADFASHIONS.COM', 'lowercase origins without a path'],
    ['https://maadfashions.com:443', 'lowercase origins without a path'],
    ['https://user:pass@maadfashions.com', 'lowercase origins without a path'],
    ['ftp://maadfashions.com', 'must use http or https'],
    ['javascript:alert(1)', 'must use http or https'],
  ])('rejects %p', (FRONTEND_URL, message) => {
    expect(() =>
      frontendOrigins({ NODE_ENV: 'development', FRONTEND_URL }),
    ).toThrow(message);
  });

  it('rejects one bad entry even when the others are valid', () => {
    expect(() =>
      frontendOrigins({
        NODE_ENV: 'production',
        FRONTEND_URL: `${APEX},https://www.maadfashions.com/admin`,
      }),
    ).toThrow('without a path');
  });

  it('rejects http origins in production', () => {
    expect(() =>
      frontendOrigins({
        NODE_ENV: 'production',
        FRONTEND_URL: `${APEX},http://www.maadfashions.com`,
      }),
    ).toThrow('must use https in production: http://www.maadfashions.com');
  });

  it('requires at least one origin in production', () => {
    for (const FRONTEND_URL of [undefined, '', ' , /']) {
      expect(() =>
        frontendOrigins({ NODE_ENV: 'production', FRONTEND_URL }),
      ).toThrow(
        'FRONTEND_URL must list the storefront origin(s) in production.',
      );
    }
  });
});

describe('canonicalFrontendUrl', () => {
  it('uses the first origin for links', () => {
    expect(
      canonicalFrontendUrl({
        NODE_ENV: 'production',
        FRONTEND_URL: `${APEX}/,${WWW}`,
      }),
    ).toBe(APEX);
  });

  it('falls back to the local Vite server in development', () => {
    expect(canonicalFrontendUrl({ NODE_ENV: 'development' })).toBe(
      'http://localhost:5173',
    );
  });
});
