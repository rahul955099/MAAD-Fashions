import {
  getLocalMediaBaseUrl,
  isAllowedMediaUrl,
  isLocalMediaEnabled,
} from './media-url';

const UUID = '3f2b8c1e-9a4d-4b7e-8c21-5d6e7f8a9b0c';
const localEnv = {
  NODE_ENV: 'development',
  MEDIA_STORAGE: 'local',
  PUBLIC_API_URL: 'http://localhost:3000',
};

describe('media URL rules', () => {
  it('accepts HTTPS media URLs in every environment', () => {
    expect(
      isAllowedMediaUrl('https://res.cloudinary.com/x/image.png', {
        NODE_ENV: 'production',
      }),
    ).toBe(true);
  });

  it('rejects non-HTTPS and credential-bearing URLs by default', () => {
    for (const value of [
      'http://example.com/a.png',
      `http://localhost:3000/uploads/products/${UUID}.png`,
      'https://user:pass@example.com/a.png',
      'javascript:alert(1)',
      '',
      42,
    ]) {
      expect(isAllowedMediaUrl(value, { NODE_ENV: 'development' })).toBe(false);
    }
  });

  it('accepts only generated local upload paths when local media is enabled', () => {
    expect(
      isAllowedMediaUrl(
        `http://localhost:3000/uploads/products/${UUID}.png`,
        localEnv,
      ),
    ).toBe(true);

    for (const value of [
      'http://localhost:3000/uploads/products/../../package.json',
      'http://localhost:3000/uploads/products/evil.png',
      `http://localhost:3000/other/${UUID}.png`,
      `http://localhost:4000/uploads/products/${UUID}.png`,
      `http://evil.example/uploads/products/${UUID}.png`,
    ]) {
      expect(isAllowedMediaUrl(value, localEnv)).toBe(false);
    }
  });

  it('refuses local media storage in production', () => {
    expect(() =>
      isLocalMediaEnabled({ NODE_ENV: 'production', MEDIA_STORAGE: 'local' }),
    ).toThrow('only allowed when NODE_ENV is development or test');
    expect(
      isLocalMediaEnabled({ NODE_ENV: 'production', MEDIA_STORAGE: undefined }),
    ).toBe(false);
  });

  it('requires a localhost PUBLIC_API_URL for local media', () => {
    expect(getLocalMediaBaseUrl(localEnv)).toBe(
      'http://localhost:3000/uploads/',
    );
    expect(() =>
      getLocalMediaBaseUrl({
        ...localEnv,
        PUBLIC_API_URL: 'https://api.example.com',
      }),
    ).toThrow('must point to localhost');
    expect(() =>
      getLocalMediaBaseUrl({ ...localEnv, PUBLIC_API_URL: '' }),
    ).toThrow('PUBLIC_API_URL must be set');
  });
});
