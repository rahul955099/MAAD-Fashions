import { EventEmitter } from 'node:events';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import {
  Controller,
  INestApplication,
  Module,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  ThrottlerGuard,
  ThrottlerModule,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import Redis from 'ioredis';
import request from 'supertest';
import type { App } from 'supertest/types';

import {
  FailClosedThrottlerStorage,
  RATE_LIMIT_REDIS_OPTIONS,
  RATE_LIMIT_UNAVAILABLE_MESSAGE,
  createThrottlerStorage,
  watchRedisConnection,
} from './throttler-storage';

const RECORD = {
  totalHits: 1,
  timeToExpire: 60,
  isBlocked: false,
  timeToBlockExpire: 0,
};

describe('createThrottlerStorage', () => {
  it('requires shared storage in production', () => {
    expect(() => createThrottlerStorage({ NODE_ENV: 'production' })).toThrow(
      'REDIS_URL is required for production rate limiting.',
    );
  });

  it('does not connect to Redis during local development', () => {
    const createClient = jest.fn();
    expect(
      createThrottlerStorage(
        { NODE_ENV: 'development', REDIS_URL: 'redis://local-test.invalid' },
        createClient,
      ),
    ).toBeUndefined();
    expect(createClient).not.toHaveBeenCalled();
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

  it('wraps the Redis store so that production fails closed', () => {
    const client = new Redis({ lazyConnect: true });
    const createClient = jest.fn().mockReturnValue(client);

    const storage = createThrottlerStorage(
      { NODE_ENV: 'production', REDIS_URL: 'redis://rate-limit.invalid:6379' },
      createClient,
    );

    expect(createClient).toHaveBeenCalledWith(
      'redis://rate-limit.invalid:6379',
    );
    expect(storage).toBeInstanceOf(FailClosedThrottlerStorage);
    client.disconnect();
  });
});

describe('RATE_LIMIT_REDIS_OPTIONS', () => {
  it('never queues commands while Redis is unreachable', () => {
    expect(RATE_LIMIT_REDIS_OPTIONS.enableOfflineQueue).toBe(false);
    expect(RATE_LIMIT_REDIS_OPTIONS.maxRetriesPerRequest).toBe(1);
    expect(RATE_LIMIT_REDIS_OPTIONS.connectTimeout).toBeLessThanOrEqual(5_000);
  });

  it('keeps reconnecting with bounded back-off', () => {
    const retry = RATE_LIMIT_REDIS_OPTIONS.retryStrategy!;
    expect(retry(1)).toBe(200);
    expect(retry(5)).toBe(1_000);
    expect(retry(1_000)).toBe(5_000);
  });
});

describe('watchRedisConnection', () => {
  const secretUrlError = Object.assign(
    new Error('connect ECONNREFUSED 10.1.2.3:6379 redis://:s3cret@red-host'),
    { code: 'ECONNREFUSED' },
  );

  it('logs an outage once and the recovery once, without the URL or secrets', () => {
    const client = new EventEmitter();
    const logger = { error: jest.fn(), log: jest.fn() };
    watchRedisConnection(client, logger);

    client.emit('ready'); // first connection: nothing to report
    for (let attempt = 0; attempt < 25; attempt += 1) {
      client.emit('error', secretUrlError);
    }
    expect(logger.error).toHaveBeenCalledTimes(1);
    const [message] = logger.error.mock.calls[0] as [string];
    expect(message).toContain('(ECONNREFUSED)');
    expect(message).not.toMatch(/s3cret|red-host|10\.1\.2\.3|redis:\/\//);

    client.emit('ready');
    client.emit('ready');
    expect(logger.log).toHaveBeenCalledTimes(1);

    client.emit('error', secretUrlError);
    expect(logger.error).toHaveBeenCalledTimes(2);
  });

  it('omits error codes that do not look like codes', () => {
    const client = new EventEmitter();
    const logger = { error: jest.fn(), log: jest.fn() };
    watchRedisConnection(client, logger);

    client.emit('error', { code: 'redis://:pw@host' });
    expect((logger.error.mock.calls[0] as [string])[0]).not.toContain(
      'redis://',
    );
  });
});

describe('FailClosedThrottlerStorage', () => {
  it('refuses with 503 while the store is unavailable and recovers by itself', async () => {
    const store: ThrottlerStorage = {
      increment: jest
        .fn()
        .mockRejectedValueOnce(
          new Error(
            "Stream isn't writeable and enableOfflineQueue options is false",
          ),
        )
        .mockResolvedValueOnce(RECORD),
    };
    const storage = new FailClosedThrottlerStorage(store);

    await expect(
      storage.increment('k', 60_000, 5, 60_000, 'default'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    await expect(
      storage.increment('k', 60_000, 5, 60_000, 'default'),
    ).resolves.toEqual(RECORD);
  });

  it('closes the Redis client on application shutdown', async () => {
    const client = {
      quit: jest.fn().mockResolvedValue('OK'),
      disconnect: jest.fn(),
    };
    await new FailClosedThrottlerStorage(
      { increment: jest.fn() },
      client,
    ).onApplicationShutdown();
    expect(client.quit).toHaveBeenCalled();
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('force-disconnects when a graceful quit is impossible', async () => {
    const client = {
      quit: jest.fn().mockRejectedValue(new Error('Connection is closed.')),
      disconnect: jest.fn(),
    };
    await new FailClosedThrottlerStorage(
      { increment: jest.fn() },
      client,
    ).onApplicationShutdown();
    expect(client.disconnect).toHaveBeenCalled();
  });
});

@Controller('limited')
class LimitedController {
  @Post()
  @UseGuards(ThrottlerGuard)
  hit() {
    return { ok: true };
  }
}

const CONNECT_TIMEOUT_IN_TEST_MS = 500;

describe('rate-limited route with Redis unreachable (real ioredis client)', () => {
  let app: INestApplication;
  let client: Redis;
  const logger = { error: jest.fn(), log: jest.fn() };

  beforeAll(async () => {
    // Port 1 on loopback: connection refused immediately, nothing listens.
    // A shorter connect timeout only so ioredis's internal connect timer
    // (left running after a refused connection) expires before Jest exits;
    // the production values are asserted in RATE_LIMIT_REDIS_OPTIONS above.
    client = new Redis('redis://127.0.0.1:1', {
      ...RATE_LIMIT_REDIS_OPTIONS,
      connectTimeout: CONNECT_TIMEOUT_IN_TEST_MS,
    });
    watchRedisConnection(client, logger);
    const storage = new FailClosedThrottlerStorage(
      new ThrottlerStorageRedisService(client),
      client,
    );

    @Module({
      imports: [
        ThrottlerModule.forRoot({
          throttlers: [{ ttl: 60_000, limit: 5 }],
          storage,
        }),
      ],
      controllers: [LimitedController],
    })
    class RedisDownModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [RedisDownModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    client.disconnect();
    await new Promise((resolve) =>
      setTimeout(resolve, CONNECT_TIMEOUT_IN_TEST_MS + 100),
    );
  });

  it('answers 503 at once instead of hanging or letting requests through', async () => {
    const started = Date.now();
    const response = await request(app.getHttpServer() as App).post('/limited');

    expect(response.status).toBe(503);
    expect((response.body as { message: string }).message).toBe(
      RATE_LIMIT_UNAVAILABLE_MESSAGE,
    );
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it('logs the outage a single time however many reconnects fail', async () => {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
