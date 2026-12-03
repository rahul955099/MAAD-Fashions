import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import {
  Logger,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import Redis, { type RedisOptions } from 'ioredis';

type ThrottlerEnvironment = {
  NODE_ENV?: string;
  REDIS_URL?: string;
};

type ThrottlerRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

type ClosableRedis = {
  quit(): Promise<unknown>;
  disconnect(): void;
};

type ConnectionEvents = {
  on(event: 'error', listener: (error: unknown) => void): unknown;
  on(event: 'ready', listener: () => void): unknown;
};

type ConnectionLogger = Pick<Logger, 'error' | 'log'>;

export const RATE_LIMIT_UNAVAILABLE_MESSAGE =
  'This service is temporarily unavailable. Please try again in a minute.';

/**
 * ioredis options for the rate-limit store. The defaults (offline queue on,
 * 20 retries per command) held sign-in requests open for about 45 seconds
 * when Redis was down. With these, a request fails at once instead.
 */
export const RATE_LIMIT_REDIS_OPTIONS: RedisOptions = {
  // Do not queue commands while disconnected: reject them immediately.
  enableOfflineQueue: false,
  // A command caught by a dropped connection is retried once, then fails.
  maxRetriesPerRequest: 1,
  connectTimeout: 5_000,
  // Keep reconnecting in the background with bounded back-off
  // (0.2 s, 0.4 s, ... capped at 5 s), so service resumes on its own.
  retryStrategy: (attempt: number) => Math.min(attempt * 200, 5_000),
};

/**
 * Logs connection loss once and recovery once, instead of one line per
 * reconnect attempt. Only the error code (e.g. ECONNREFUSED) is logged: never
 * the message, host, URL or credentials.
 */
export function watchRedisConnection(
  client: ConnectionEvents,
  logger: ConnectionLogger,
) {
  let available = true;

  client.on('error', (error: unknown) => {
    if (!available) {
      return;
    }
    available = false;
    const code = (error as { code?: unknown } | null)?.code;
    const safeCode =
      typeof code === 'string' && /^[A-Z0-9_]{2,40}$/.test(code)
        ? ` (${code})`
        : '';
    logger.error(
      `Rate-limit store unavailable${safeCode}. Rate-limited routes refuse requests until it reconnects.`,
    );
  });

  client.on('ready', () => {
    if (available) {
      return;
    }
    available = true;
    logger.log('Rate-limit store reconnected. Rate limiting is active again.');
  });
}

/**
 * Fails closed: if the shared store cannot be reached, the protected request
 * is refused with 503 instead of being let through unthrottled (and instead
 * of a generic 500). It recovers by itself once the store answers again.
 */
export class FailClosedThrottlerStorage
  implements ThrottlerStorage, OnApplicationShutdown
{
  constructor(
    private readonly store: ThrottlerStorage,
    private readonly client?: ClosableRedis,
  ) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerRecord> {
    try {
      return await this.store.increment(
        key,
        ttl,
        limit,
        blockDuration,
        throttlerName,
      );
    } catch {
      throw new ServiceUnavailableException(RATE_LIMIT_UNAVAILABLE_MESSAGE);
    }
  }

  // Runs after the HTTP server has drained (see main.ts), so in-flight
  // requests can still be rate-limited during a graceful shutdown.
  async onApplicationShutdown() {
    if (!this.client) {
      return;
    }
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }
}

export function createRateLimitRedis(url: string): Redis {
  const client = new Redis(url, RATE_LIMIT_REDIS_OPTIONS);
  watchRedisConnection(client, new Logger('RateLimitStore'));
  return client;
}

export function createThrottlerStorage(
  env: ThrottlerEnvironment = process.env,
  createClient: (url: string) => Redis = createRateLimitRedis,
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

  const client = createClient(env.REDIS_URL);
  return new FailClosedThrottlerStorage(
    new ThrottlerStorageRedisService(client),
    client,
  );
}
