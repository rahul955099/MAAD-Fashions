import { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';

import { configureApp } from '../app-setup';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CustomersController } from '../customers/customers.controller';
import { CustomersService } from '../customers/customers.service';
import { OrdersController } from '../orders/orders.controller';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { CloudinaryService } from '../products/cloudinary.service';
import { ProductsController } from '../products/products.controller';
import { ProductsService } from '../products/products.service';
import { AuditService } from '../audit/audit.service';

// Test-only signing key; never used outside this in-memory test app.
const TEST_JWT_SECRET = 'list-endpoint-test-secret-0123456789abcdef';

describe('List endpoints over HTTP (pagination, validation, authorization)', () => {
  let app: INestApplication;
  let server: App;
  let adminToken: string;
  let customerToken: string;

  const prisma = {
    product: { findMany: jest.fn(), count: jest.fn() },
    // No hidden categories here; hiding is covered by the DB tests.
    category: { findMany: jest.fn(), count: jest.fn() },
    order: {
      findMany: jest.fn(),
      count: jest.fn(),
      // Per-status totals added to the admin order page.
      groupBy: jest.fn().mockResolvedValue([]),
    },
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
    },
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: TEST_JWT_SECRET })],
      controllers: [ProductsController, OrdersController, CustomersController],
      providers: [
        ProductsService,
        OrdersService,
        MailService,
        CustomersService,
        JwtAuthGuard,
        RolesGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: {} },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as App;

    const jwt = moduleRef.get(JwtService);
    adminToken = await jwt.signAsync({
      sub: 1,
      email: 'admin@example.test',
      role: 'ADMIN',
    });
    customerToken = await jwt.signAsync({
      sub: 2,
      email: 'customer@example.test',
      role: 'CUSTOMER',
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    for (const model of Object.values(prisma)) {
      model.findMany.mockResolvedValue([{ id: 1 }]);
      model.count.mockResolvedValue(1);
    }
    prisma.category.findMany.mockResolvedValue([]);
    // JwtAuthGuard re-reads the account: sub 1 = ADMIN with the list
    // permissions granted explicitly (ADMIN has none by default), sub 2 =
    // CUSTOMER.
    prisma.user.findUnique.mockImplementation(
      ({ where }: { where: { id: number } }) =>
        Promise.resolve({
          id: where.id,
          email:
            where.id === 1 ? 'admin@example.test' : 'customer@example.test',
          role: where.id === 1 ? 'ADMIN' : 'CUSTOMER',
          isActive: true,
          tokenVersion: 0,
          permissions:
            where.id === 1
              ? ['orders.view', 'customers.view', 'products.manage']
              : [],
        }),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  describe('public product browsing', () => {
    it('returns the legacy array without authentication', async () => {
      const response = await request(server).get('/products');

      expect(response.status).toBe(200);
      expect(response.body).toEqual([{ id: 1 }]);
    });

    it('returns a paginated envelope without authentication', async () => {
      const response = await request(server).get(
        '/products?page=1&limit=2&category=Dresses&search=silk',
      );

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        items: [{ id: 1 }],
        page: 1,
        limit: 2,
        total: 1,
        totalPages: 1,
      });
    });

    it.each(['/products?v=2', '/products?page[x]=1'])(
      'still ignores unrelated query parameters at %s',
      async (path) => {
        // Express 5's simple query parser keeps `page[x]` as a literal key,
        // so it is an unknown parameter, not a nested `page` value.
        const response = await request(server).get(path);

        expect(response.status).toBe(200);
        expect(response.body).toEqual([{ id: 1 }]);
      },
    );

    it.each([
      '/products?page=0',
      '/products?limit=101',
      '/products?page=abc',
      '/products?page=1&page=2',
      '/products?category=Shoes',
    ])('rejects invalid input at %s with 400', async (path) => {
      const response = await request(server).get(path);

      expect(response.status).toBe(400);
      expect(prisma.product.findMany).not.toHaveBeenCalled();
    });
  });

  describe.each([
    ['/orders', 'order'],
    ['/customers', 'user'],
    ['/products/admin', 'product'],
  ] as const)('admin list %s', (path, model) => {
    it('requires authentication', async () => {
      const response = await request(server).get(`${path}?page=1`);

      expect(response.status).toBe(401);
      expect(prisma[model].findMany).not.toHaveBeenCalled();
    });

    it('forbids customer tokens', async () => {
      const response = await request(server)
        .get(`${path}?page=1`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
      expect(prisma[model].findMany).not.toHaveBeenCalled();
    });

    it('returns the legacy array to administrators without pagination', async () => {
      const response = await request(server)
        .get(path)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual([{ id: 1 }]);
    });

    it('returns a paginated envelope to administrators', async () => {
      prisma[model].count.mockResolvedValue(30);

      const response = await request(server)
        .get(`${path}?page=2&limit=10`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      const { statusCounts, ...envelope } = response.body as Record<
        string,
        unknown
      >;
      expect(envelope).toEqual({
        items: [{ id: 1 }],
        page: 2,
        limit: 10,
        total: 30,
        totalPages: 3,
      });
      // Only the order list adds store-wide totals per status.
      if (model === 'order') {
        expect(statusCounts).toMatchObject({ PENDING: 0, DELIVERED: 0 });
      } else {
        expect(statusCounts).toBeUndefined();
      }
    });

    it('rejects invalid pagination from administrators with 400', async () => {
      const response = await request(server)
        .get(`${path}?limit=0`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(400);
    });
  });

  it('rejects an unknown order status filter', async () => {
    const response = await request(server)
      .get('/orders?status=LOST')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(400);
  });
});
