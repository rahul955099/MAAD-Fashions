import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';

type ThrottlerEnvironment = {
  NODE_ENV?: string;
  REDIS_URL?: string;
};

export function createThrottlerStorage(
  env: ThrottlerEnvironment = process.env,
) {
  if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
    return undefined;
  }

  if (env.NODE_ENV !== 'production') {
    throw new Error(
      'NODE_ENV must be explicitly set to development, test, or production.',
    );
  }

  if (!env.REDIS_URL) {
    throw new Error('REDIS_URL is required for production rate limiting.');
  }

  return new ThrottlerStorageRedisService(env.REDIS_URL);
}
