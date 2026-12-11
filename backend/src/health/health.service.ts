import { Inject, Injectable, Optional } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';

export type DependencyStatus = 'up' | 'down' | 'not-configured';

/** Liveness: the process is running. No dependency is contacted. */
export type LivenessReport = {
  status: 'ok';
  uptimeSeconds: number;
  timestamp: string;
};

/** Answers true when the Redis at `url` replies PONG in time. */
export type RedisPing = (url: string) => Promise<boolean>;

/** Optional provider to replace the Redis probe (tests). */
export const REDIS_PING = Symbol('REDIS_PING');

export type HealthReport = {
  status: 'ok' | 'degraded' | 'error';
  checks: {
    database: DependencyStatus;
    redis: DependencyStatus;
  };
  uptimeSeconds: number;
  timestamp: string;
};

const CHECK_TIMEOUT_MS = 2_000;

/**
 * Dependency results are reused for this long, so frequent polling (or many
 * monitors at once) opens at most one PostgreSQL query and one Redis
 * connection per window. Status, uptime and timestamp are always fresh.
 */
export const READINESS_CACHE_MS = 5_000;

type DependencyChecks = HealthReport['checks'];

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('timeout')),
      CHECK_TIMEOUT_MS,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error('check failed'));
      },
    );
  });
}

/**
 * One short-lived connection per check, so a broken shared client can never
 * make the probe lie. Never logs the URL or the error.
 */
export async function pingRedis(url: string): Promise<boolean> {
  const client = new Redis(url, {
    lazyConnect: true,
    connectTimeout: CHECK_TIMEOUT_MS,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
    enableOfflineQueue: false,
  });
  client.on('error', () => undefined);

  try {
    await withTimeout(client.connect());
    return (await withTimeout(client.ping())) === 'PONG';
  } catch {
    return false;
  } finally {
    client.disconnect();
  }
}

/**
 * Reports dependency reachability only. It never includes connection
 * strings, host names, error messages, or other configuration values.
 */
@Injectable()
export class HealthService {
  private cached?: {
    key: string;
    expiresAt: number;
    checks: Promise<DependencyChecks>;
  };

  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(REDIS_PING)
    private readonly redisPing: RedisPing = pingRedis,
  ) {}

  /** Liveness: answers without touching PostgreSQL or Redis. */
  live(): LivenessReport {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Readiness: PostgreSQL is always required; Redis is required in
   * production (shared rate limiting). status 'error' means not ready.
   */
  async check(
    env: NodeJS.ProcessEnv = process.env,
    now: number = Date.now(),
  ): Promise<HealthReport> {
    const { database, redis } = await this.dependencyChecks(env, now);

    // Production rate limiting depends on Redis, so it is required there.
    const redisRequired = env.NODE_ENV === 'production';
    let status: HealthReport['status'] = 'ok';
    if (database === 'down' || (redisRequired && redis !== 'up')) {
      status = 'error';
    } else if (redis === 'down') {
      status = 'degraded';
    }

    return {
      status,
      checks: { database, redis },
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  /** Forgets the cached dependency results (tests, or after config changes). */
  clearCache() {
    this.cached = undefined;
  }

  private dependencyChecks(
    env: NodeJS.ProcessEnv,
    now: number,
  ): Promise<DependencyChecks> {
    // Kept in memory only; never returned or logged.
    const key = `${env.NODE_ENV ?? ''}|${env.REDIS_URL ?? ''}`;
    if (this.cached && this.cached.key === key && now < this.cached.expiresAt) {
      return this.cached.checks;
    }

    const checks = Promise.all([
      this.checkDatabase(),
      this.checkRedis(env.REDIS_URL),
    ]).then(([database, redis]) => ({ database, redis }));
    this.cached = { key, expiresAt: now + READINESS_CACHE_MS, checks };
    return checks;
  }

  private async checkDatabase(): Promise<DependencyStatus> {
    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`);
      return 'up';
    } catch {
      return 'down';
    }
  }

  private async checkRedis(url: string | undefined): Promise<DependencyStatus> {
    if (!url) {
      return 'not-configured';
    }

    try {
      return (await this.redisPing(url)) ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }
}
