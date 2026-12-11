import {
  Controller,
  ExecutionContext,
  Get,
  Module,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AdminTeamController } from '../admin-team/admin-team.controller';
import { AdminTeamService } from '../admin-team/admin-team.service';
import { AdminInvitationService } from '../admin-team/admin-invitation.service';
import { AuditService } from '../audit/audit.service';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { resolveTrustProxy } from './trust-proxy';

// Addresses from the documentation ranges (RFC 5737).
const CLIENT_A = '203.0.113.7';
const CLIENT_B = '198.51.100.20';
const EDGE = '192.0.2.50'; // stands in for the CDN edge appended by the platform proxy
const SPOOFED = '6.6.6.6';

@Controller('probe')
class ProbeController {
  @Get('ip')
  ip(@Req() req: Request) {
    return { ip: req.ip };
  }

  @Post('limited')
  @UseGuards(ThrottlerGuard)
  limited(@Req() req: Request) {
    return { ip: req.ip };
  }
}

const authService = {
  register: jest.fn().mockResolvedValue({ ok: true }),
  login: jest.fn().mockResolvedValue({ ok: true }),
  adminLogin: jest.fn().mockResolvedValue({ ok: true }),
};
const teamService = {
  reissueInvite: jest.fn().mockResolvedValue({ ok: true }),
};

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 5 }])],
  controllers: [ProbeController, AuthController, AdminTeamController],
  providers: [
    { provide: AuthService, useValue: authService },
    { provide: AdminTeamService, useValue: teamService },
    { provide: AdminInvitationService, useValue: {} },
    { provide: AuditService, useValue: {} },
  ],
})
class ClientIpTestModule {}

async function createApp(trustProxyHops: string | undefined) {
  const moduleRef = await Test.createTestingModule({
    imports: [ClientIpTestModule],
  })
    .overrideGuard(JwtAuthGuard)
    .useValue({
      canActivate: (context: ExecutionContext) => {
        context.switchToHttp().getRequest<{ user: unknown }>().user = {
          sub: 1,
        };
        return true;
      },
    })
    .overrideGuard(RolesGuard)
    .useValue({ canActivate: () => true })
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  // The same call main.ts makes.
  app.set(
    'trust proxy',
    resolveTrustProxy({ TRUST_PROXY_HOPS: trustProxyHops }),
  );
  await app.init();
  return app;
}

const forwardedFor = (...entries: string[]) => entries.join(', ');
const ipOf = (response: { body: unknown }) =>
  (response.body as { ip: string }).ip;

describe('client IP behind a trusted proxy chain (TRUST_PROXY_HOPS=2)', () => {
  let app: NestExpressApplication;
  let server: App;

  beforeAll(async () => {
    app = await createApp('2');
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it('uses the address the outermost trusted proxy saw', async () => {
    const response = await request(server)
      .get('/probe/ip')
      .set('X-Forwarded-For', forwardedFor(CLIENT_A, EDGE));

    expect(response.body).toEqual({ ip: CLIENT_A });
  });

  it('ignores addresses a client adds to X-Forwarded-For itself', async () => {
    const response = await request(server)
      .get('/probe/ip')
      .set('X-Forwarded-For', forwardedFor(SPOOFED, CLIENT_A, EDGE));

    expect(response.body).toEqual({ ip: CLIENT_A });
  });

  it('falls back to the socket address when the header is absent', async () => {
    const response = await request(server).get('/probe/ip');

    expect(ipOf(response)).not.toBe(CLIENT_A);
    expect(ipOf(response)).toMatch(/127\.0\.0\.1|::1/);
  });

  it('records the client IP in login history (auth controller)', async () => {
    await request(server)
      .post('/auth/login')
      .set('X-Forwarded-For', forwardedFor(SPOOFED, CLIENT_A, EDGE))
      .set('User-Agent', 'client-ip-test')
      .send({ email: 'a@example.test', password: 'Password123' });

    expect(authService.login).toHaveBeenCalledWith(expect.anything(), {
      ipAddress: CLIENT_A,
      userAgent: 'client-ip-test',
    });
  });

  it('records the client IP in audit entries (admin team controller)', async () => {
    await request(server)
      .post('/admin/team/9/reinvite')
      .set('X-Forwarded-For', forwardedFor(SPOOFED, CLIENT_B, EDGE));

    expect(teamService.reissueInvite).toHaveBeenCalledWith(1, 9, CLIENT_B);
  });

  it('rate-limits each client separately and cannot be bypassed by spoofing', async () => {
    const send = (...chain: string[]) =>
      request(server)
        .post('/probe/limited')
        .set('X-Forwarded-For', forwardedFor(...chain));

    const clientA: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      clientA.push((await send(CLIENT_A, EDGE)).status);
    }
    expect(clientA).toEqual([201, 201, 201, 201, 201, 429]);

    // A spoofed left-most entry does not give client A a fresh budget.
    expect((await send(SPOOFED, CLIENT_A, EDGE)).status).toBe(429);

    // A different client still has its own budget.
    expect((await send(CLIENT_B, EDGE)).status).toBe(201);
  });
});

describe('client IP with no trusted proxy (local default)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createApp(undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  it('ignores X-Forwarded-For entirely', async () => {
    const response = await request(app.getHttpServer())
      .get('/probe/ip')
      .set('X-Forwarded-For', forwardedFor(CLIENT_A, EDGE));

    expect(ipOf(response)).not.toBe(CLIENT_A);
    expect(ipOf(response)).not.toBe(EDGE);
  });

  it('cannot be used to escape the rate limit by changing the header', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const response = await request(app.getHttpServer())
        .post('/probe/limited')
        .set('X-Forwarded-For', `203.0.113.${attempt + 1}`);
      statuses.push(response.status);
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });
});
