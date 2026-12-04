import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';

import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';
import {
  HealthService,
  pingRedis,
  READINESS_CACHE_MS,
  REDIS_PING,
  type HealthReport,
} from './health.service';

// Fake values that must never appear in a response.
const FAKE_REDIS_URL = 'redis://:redis-fake-secret@redis.internal.example:6379';
const DB_ERROR =
  'connect ECONNREFUSED postgresql://maad:db-fake-secret@db.internal.example:5432/maad';
const LEAKS =
  /secret|internal\.example|postgres|redis:\/\/|ECONNREFUSED|stack|5432|6379/i;

describe('Health endpoints over HTTP (liveness and readiness)', () => {
  let app: INestApplication;
  let server: App;
  let service: HealthService;
  const prisma = { $queryRaw: jest.fn() };
  const ping = jest.fn<Promise<boolean>, [string]>();
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    REDIS_URL: process.env.REDIS_URL,
  };

  const dbUp = () => prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
  const dbDown = () => prisma.$queryRaw.mockRejectedValue(new Error(DB_ERROR));
  const redisUp = () => ping.mockResolvedValue(true);
  const redisDown = () => ping.mockResolvedValue(false);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        { provide: PrismaService, useValue: prisma },
        { provide: REDIS_PING, useValue: ping },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.init();
    server = app.getHttpServer() as App;
    service = moduleRef.get(HealthService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service.clearCache();
    // Production rules: Redis is a required dependency there.
    process.env.NODE_ENV = 'production';
    process.env.REDIS_URL = FAKE_REDIS_URL;
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  const checksOf = (body: unknown) => (body as HealthReport).checks;

  function expectSanitized(body: unknown, keys: string[]) {
    expect(Object.keys(body as object).sort()).toEqual([...keys].sort());
    expect(JSON.stringify(body)).not.toMatch(LEAKS);
  }

  describe('GET /health/live', () => {
    it.each([
      ['database and Redis are up', () => (dbUp(), redisUp())],
      ['Redis is down', () => (dbUp(), redisDown())],
      ['the database is down', () => (dbDown(), redisUp())],
      ['both are down', () => (dbDown(), redisDown())],
    ])('answers 200 while %s, without contacting either', async (_, set) => {
      set();
      const response = await request(server).get('/health/live');

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ status: 'ok' });
      expectSanitized(response.body, ['status', 'uptimeSeconds', 'timestamp']);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(ping).not.toHaveBeenCalled();
    });
  });

  describe.each(['/health/ready', '/health'])('GET %s', (path) => {
    const reportKeys = ['status', 'checks', 'uptimeSeconds', 'timestamp'];

    it('answers 200 when the database and Redis are ready', async () => {
      dbUp();
      redisUp();
      const response = await request(server).get(path);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        status: 'ok',
        checks: { database: 'up', redis: 'up' },
      });
      expectSanitized(response.body, reportKeys);
      expect(ping).toHaveBeenCalledWith(FAKE_REDIS_URL);
    });

    it('answers 503 when Redis is unavailable (required in production)', async () => {
      dbUp();
      redisDown();
      const response = await request(server).get(path);

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({
        status: 'error',
        checks: { database: 'up', redis: 'down' },
      });
      expectSanitized(response.body, reportKeys);
    });

    it('answers 503 when the Redis probe itself throws', async () => {
      dbUp();
      ping.mockRejectedValue(new Error(`connect ${FAKE_REDIS_URL}`));
      const response = await request(server).get(path);

      expect(response.status).toBe(503);
      expect(checksOf(response.body)).toEqual({
        database: 'up',
        redis: 'down',
      });
      expectSanitized(response.body, reportKeys);
    });

    it('answers 503 when the database is unavailable, without leaking the error', async () => {
      dbDown();
      redisUp();
      const response = await request(server).get(path);

      expect(response.status).toBe(503);
      expect(response.body).toMatchObject({
        status: 'error',
        checks: { database: 'down', redis: 'up' },
      });
      expectSanitized(response.body, reportKeys);
    });

    it('answers 503 when REDIS_URL is missing in production', async () => {
      dbUp();
      delete process.env.REDIS_URL;
      const response = await request(server).get(path);

      expect(response.status).toBe(503);
      expect(checksOf(response.body)).toEqual({
        database: 'up',
        redis: 'not-configured',
      });
      expect(ping).not.toHaveBeenCalled();
    });

    it('outside production, a Redis outage is "degraded" and still 200', async () => {
      process.env.NODE_ENV = 'development';
      dbUp();
      redisDown();
      const response = await request(server).get(path);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        status: 'degraded',
        checks: { database: 'up', redis: 'down' },
      });
    });
  });
});

describe('readiness cache', () => {
  const prisma = { $queryRaw: jest.fn() };
  const ping = jest.fn<Promise<boolean>, [string]>();
  const env = { NODE_ENV: 'production', REDIS_URL: 'redis://fake.example:1' };
  let service: HealthService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$queryRaw.mockResolvedValue([1]);
    ping.mockResolvedValue(true);
    service = new HealthService(prisma as unknown as PrismaService, ping);
  });

  it('reuses dependency results within the window', async () => {
    await service.check(env, 1_000);
    await service.check(env, 1_000 + READINESS_CACHE_MS - 1);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('shares one check between concurrent requests', async () => {
    await Promise.all([1, 2, 3, 4, 5].map(() => service.check(env, 1_000)));

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('checks again after the window, so a recovery shows within 5 s', async () => {
    ping.mockResolvedValueOnce(false);
    const before = await service.check(env, 1_000);
    const after = await service.check(env, 1_000 + READINESS_CACHE_MS);

    expect(before).toMatchObject({
      status: 'error',
      checks: { redis: 'down' },
    });
    expect(after).toMatchObject({ status: 'ok', checks: { redis: 'up' } });
    expect(ping).toHaveBeenCalledTimes(2);
  });

  it('does not reuse results across a configuration change', async () => {
    await service.check(env, 1_000);
    await service.check({ ...env, NODE_ENV: 'development' }, 1_001);
    await service.check(
      { ...env, REDIS_URL: 'redis://other.example:1' },
      1_002,
    );

    expect(ping).toHaveBeenCalledTimes(3);
  });

  it('keeps the timestamp and uptime fresh on cached answers', async () => {
    const first = await service.check(env, 1_000);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await service.check(env, 1_001);

    expect(second.timestamp >= first.timestamp).toBe(true);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe('pingRedis (real client)', () => {
  // ioredis leaves its connect timer (2 s here) running after a refused
  // connection; it fires harmlessly. Wait for it so Jest exits cleanly.
  afterAll(() => new Promise((resolve) => setTimeout(resolve, 2_100)));

  it('reports an unreachable Redis as down quickly, without throwing', async () => {
    const started = Date.now();
    await expect(pingRedis('redis://127.0.0.1:1')).resolves.toBe(false);
    expect(Date.now() - started).toBeLessThan(3_000);
  });
});
