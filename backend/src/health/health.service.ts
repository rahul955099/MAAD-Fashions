import { Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';

export type DependencyStatus = 'up' | 'down' | 'not-configured';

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
 * Reports dependency reachability only. It never includes connection
 * strings, host names, error messages, or other configuration values.
 */
@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(env: NodeJS.ProcessEnv = process.env): Promise<HealthReport> {
    const [database, redis] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(env.REDIS_URL),
    ]);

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

    const client = new Redis(url, {
      lazyConnect: true,
      connectTimeout: CHECK_TIMEOUT_MS,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
      enableOfflineQueue: false,
    });
    // Connection errors are reported as "down"; never log the URL.
    client.on('error', () => undefined);

    try {
      await withTimeout(client.connect());
      const reply = await withTimeout(client.ping());
      return reply === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    } finally {
      client.disconnect();
    }
  }
}
