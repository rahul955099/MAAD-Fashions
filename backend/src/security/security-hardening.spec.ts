import { INestApplication, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';

import { AuditService } from '../audit/audit.service';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { ContactController } from '../contact/contact.controller';
import { ContactService } from '../contact/contact.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ProductsController } from '../products/products.controller';
import { ProductsService } from '../products/products.service';
import { createSecurityHeadersMiddleware } from './security-headers';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 5 }])],
  controllers: [AuthController, ContactController, ProductsController],
  providers: [
    {
      provide: AuthService,
      useValue: {
        register: jest.fn().mockResolvedValue({ ok: true }),
        login: jest.fn().mockResolvedValue({ ok: true }),
        adminLogin: jest.fn().mockResolvedValue({ ok: true }),
      },
    },
    {
      provide: ContactService,
      useValue: { createContact: jest.fn().mockResolvedValue({ ok: true }) },
    },
    {
      provide: ProductsService,
      useValue: { findAll: jest.fn().mockResolvedValue([]) },
    },
    { provide: AuditService, useValue: { record: jest.fn() } },
  ],
})
class SecurityHardeningTestModule {}

describe('Security hardening HTTP behavior', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const builder = Test.createTestingModule({
      imports: [SecurityHardeningTestModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true });
    const moduleRef = await builder.compile();

    app = moduleRef.createNestApplication();
    app.use(createSecurityHeadersMiddleware());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(['/auth/login', '/auth/admin-login', '/auth/register', '/contact'])(
    'limits public submissions to five requests at %s',
    async (path) => {
      const statuses: number[] = [];

      for (let attempt = 0; attempt < 6; attempt += 1) {
        const response = await request(app.getHttpServer()).post(path).send({});
        statuses.push(response.status);
      }

      expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
      expect(statuses[5]).toBe(429);
    },
  );

  it('does not throttle public product browsing', async () => {
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const response = await request(app.getHttpServer()).get('/products');
      expect(response.status).toBe(200);
    }
  });

  it('sets baseline Helmet security headers', async () => {
    const response = await request(app.getHttpServer()).get('/products');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
