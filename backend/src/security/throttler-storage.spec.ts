import { createThrottlerStorage } from './throttler-storage';

describe('createThrottlerStorage', () => {
  it('requires shared storage in production', () => {
    expect(() => createThrottlerStorage({ NODE_ENV: 'production' })).toThrow(
      'REDIS_URL is required for production rate limiting.',
    );
  });

  it('does not connect to Redis during local development', () => {
    expect(
      createThrottlerStorage({
        NODE_ENV: 'development',
        REDIS_URL: 'redis://local-test.invalid',
      }),
    ).toBeUndefined();
  });

  it('uses in-memory storage for tests', () => {
    expect(createThrottlerStorage({ NODE_ENV: 'test' })).toBeUndefined();
  });

  it.each([undefined, 'staging'])(
    'fails closed when NODE_ENV is %s',
    (NODE_ENV) => {
      expect(() => createThrottlerStorage({ NODE_ENV })).toThrow(
        'NODE_ENV must be explicitly set to development, test, or production.',
      );
    },
  );
});
