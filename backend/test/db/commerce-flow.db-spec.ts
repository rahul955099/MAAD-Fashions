// DATABASE INTEGRATION TESTS - run only through `npm run local:test:db`, which
// points DATABASE_URL at the isolated maad_local_test database.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app-setup';
import { GRANTABLE_PERMISSIONS } from '../../src/auth/permissions';
import { getUploadsDirectory } from '../../src/media/local-media-storage';
import { registerLocalMediaRoutes } from '../../src/media/local-media-storage';
import { PrismaService } from '../../src/prisma/prisma.service';

const databaseName = new URL(process.env.DATABASE_URL ?? 'postgres://x/none')
  .pathname;
if (process.env.RUN_DB_TESTS !== '1' || databaseName !== '/maad_local_test') {
  throw new Error(
    'Database tests must run through `npm run local:test:db` (maad_local_test only).',
  );
}

// A 1x1 PNG image.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

type OrderBody = {
  id: number;
  orderNumber: string;
  status: string;
  totalAmount: string;
  items: Array<{ size: string | null; quantity: number; price: string }>;
  payment: { method: string; status: string };
};

const run = randomBytes(4).toString('hex');
const strongPassword = () => `Tt${randomBytes(9).toString('base64url')}9z`;

describe('MAAD commerce flow against PostgreSQL (maad_local_test)', () => {
  let app: INestApplication;
  let server: App;
  let prisma: PrismaService;
  let productId: number;

  const customerA = {
    name: 'Flow Customer A',
    email: `flow-a-${run}@example.test`,
    password: strongPassword(),
  };
  const customerB = {
    name: 'Flow Customer B',
    email: `flow-b-${run}@example.test`,
    password: strongPassword(),
  };
  const admin = {
    email: `flow-admin-${run}@example.test`,
    password: strongPassword(),
  };
  let tokenA: string;
  let tokenB: string;
  let adminToken: string;

  const delivery = {
    name: 'Flow Customer A',
    email: customerA.email,
    phone: '+91 9876543210',
    address: '12 Test Street',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500001',
  };

  const stockOf = async (id: number) =>
    (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;

  const placeOrder = (token: string, quantity: number, size = 'M') =>
    request(server)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customer: delivery,
        items: [{ id: productId, quantity, size }],
        paymentMethod: 'COD',
      });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    registerLocalMediaRoutes(app);
    await app.init();
    server = app.getHttpServer() as App;
    prisma = app.get(PrismaService);

    // Test fixtures owned by this run (unique names/emails).
    const product = await prisma.product.create({
      data: {
        name: `Flow Test Saree ${run}`,
        description: 'Integration test product',
        price: '1250.50',
        category: 'Sarees',
        stock: 5,
        sizes: ['S', 'M', 'L', 'XL'],
      },
    });
    productId = product.id;

    await prisma.user.create({
      data: {
        name: 'Flow Admin',
        email: admin.email,
        passwordHash: await bcrypt.hash(admin.password, 12),
        role: 'ADMIN',
        // ADMIN defaults to the dashboard only; modules are granted explicitly.
        permissions: [...GRANTABLE_PERMISSIONS],
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports healthy database and redis', async () => {
    const response = await request(server).get('/health');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      checks: { database: 'up', redis: 'up' },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/postgres|redis:\/\//);
  });

  it('registers customers with hashed passwords and logs them in', async () => {
    for (const customer of [customerA, customerB]) {
      const registered = await request(server)
        .post('/auth/register')
        .send(customer);
      expect(registered.status).toBe(201);
      expect(JSON.stringify(registered.body)).not.toContain('passwordHash');
    }

    const stored = await prisma.user.findUniqueOrThrow({
      where: { email: customerA.email },
    });
    expect(stored.role).toBe('CUSTOMER');
    expect(stored.passwordHash).not.toBe(customerA.password);
    expect(await bcrypt.compare(customerA.password, stored.passwordHash)).toBe(
      true,
    );

    const duplicate = await request(server)
      .post('/auth/register')
      .send(customerA);
    expect(duplicate.status).toBe(409);

    const wrong = await request(server)
      .post('/auth/login')
      .send({ email: customerA.email, password: 'Wrong-pass-1' });
    expect(wrong.status).toBe(401);

    const loginA = await request(server)
      .post('/auth/login')
      .send({ email: customerA.email, password: customerA.password });
    const loginB = await request(server)
      .post('/auth/login')
      .send({ email: customerB.email, password: customerB.password });
    expect(loginA.status).toBe(201);
    tokenA = (loginA.body as { accessToken: string }).accessToken;
    tokenB = (loginB.body as { accessToken: string }).accessToken;
    expect(tokenA).toEqual(expect.any(String));
  });

  it('updates only allowed profile fields', async () => {
    const roleEscalation = await request(server)
      .patch('/auth/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Hacker', role: 'ADMIN' });
    expect(roleEscalation.status).toBe(400);

    const updated = await request(server)
      .patch('/auth/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Flow Customer A Updated', phone: '9876543210' });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      name: 'Flow Customer A Updated',
      phone: '9876543210',
      role: 'CUSTOMER',
    });
    expect(updated.body).not.toHaveProperty('passwordHash');
  });

  it('browses, searches and filters real database products', async () => {
    const search = await request(server).get(
      `/products?page=1&limit=10&search=${run}&category=sarees`,
    );
    expect(search.status).toBe(200);
    expect(search.body).toMatchObject({ total: 1, totalPages: 1 });

    const detail = await request(server).get(`/products/${productId}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({ id: productId, stock: 5 });
  });

  it('quotes the cart from database prices, ignoring client prices', async () => {
    const quote = await request(server)
      .post('/orders/quote')
      .send({ items: [{ id: productId, quantity: 2, size: 'M' }] });
    expect(quote.status).toBe(200);
    expect(quote.body).toMatchObject({ total: 2501, valid: true });

    const tampered = await request(server)
      .post('/orders/quote')
      .send({ items: [{ id: productId, quantity: 1, price: 1 }] });
    expect(tampered.status).toBe(400);
  });

  it('quotes and refuses sizes the product is not offered in', async () => {
    const quote = await request(server)
      .post('/orders/quote')
      .send({
        items: [
          { id: productId, quantity: 1, size: 'XXL' },
          { id: productId, quantity: 1 },
          { id: productId, quantity: 1, size: 'm' },
        ],
      });
    expect(quote.status).toBe(200);
    const lines = (
      quote.body as {
        valid: boolean;
        items: Array<{
          size: string | null;
          sizes: string[];
          available: boolean;
          issue: string | null;
        }>;
      }
    ).items;
    expect((quote.body as { valid: boolean }).valid).toBe(false);
    expect(lines[0]).toMatchObject({
      available: false,
      issue: 'Size XXL is not available for this product.',
      sizes: ['S', 'M', 'L', 'XL'],
    });
    expect(lines[1]).toMatchObject({
      available: false,
      issue: 'Choose a size for this product.',
    });
    expect(lines[2]).toMatchObject({ size: 'M', available: true, issue: null });

    for (const size of ['XXL', '']) {
      const refused = await placeOrder(tokenA, 1, size);
      expect(refused.status).toBe(400);
    }
    expect(await stockOf(productId)).toBe(5);
  });

  let firstOrder: OrderBody;

  it('places a COD order that is stored with size, DB price and stock deduction', async () => {
    const response = await placeOrder(tokenA, 2, 'M');
    expect(response.status).toBe(201);
    firstOrder = response.body as OrderBody;

    expect(firstOrder.orderNumber).toMatch(/^MAAD-[A-Z0-9]{12}$/);
    expect(firstOrder.payment).toMatchObject({
      method: 'COD',
      status: 'PENDING',
    });

    const stored = await prisma.order.findUniqueOrThrow({
      where: { id: firstOrder.id },
      include: { items: true, payment: true, user: true },
    });
    expect(stored.user.email).toBe(customerA.email);
    expect(stored.status).toBe('PENDING');
    expect(stored.totalAmount.toFixed(2)).toBe('2501.00');
    expect(stored.items).toHaveLength(1);
    expect(stored.items[0]).toMatchObject({ quantity: 2, size: 'M' });
    expect(stored.items[0].price.toFixed(2)).toBe('1250.50');
    expect(stored.payment?.status).toBe('PENDING');
    expect(stored.postalCode).toBe('500001');
    expect(await stockOf(productId)).toBe(3);
  });

  it('rejects overselling without changing stock', async () => {
    const response = await placeOrder(tokenA, 4);
    expect(response.status).toBe(400);
    expect(await stockOf(productId)).toBe(3);
  });

  it('allows only one of two concurrent orders for the last units', async () => {
    const results = await Promise.all([
      placeOrder(tokenA, 3, 'L'),
      placeOrder(tokenB, 3, 'S'),
    ]);
    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([201, 400]);
    expect(await stockOf(productId)).toBe(0);

    // Return the units by having the successful customer cancel.
    const winner = results.find((result) => result.status === 201)!;
    const winnerToken = winner === results[0] ? tokenA : tokenB;
    const cancel = await request(server)
      .patch(`/orders/my-orders/${(winner.body as OrderBody).id}/cancel`)
      .set('Authorization', `Bearer ${winnerToken}`);
    expect(cancel.status).toBe(200);
    expect(await stockOf(productId)).toBe(3);
  });

  it('blocks unauthorized and cross-customer access', async () => {
    expect((await request(server).get('/orders')).status).toBe(401);
    expect(
      (
        await request(server)
          .get('/orders')
          .set('Authorization', `Bearer ${tokenA}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(server)
          .get('/customers')
          .set('Authorization', `Bearer ${tokenA}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(server)
          .post('/products')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({ name: 'x', price: 1, category: 'Sarees' })
      ).status,
    ).toBe(403);

    // Customer B cannot cancel customer A's order (reported as not found).
    const foreignCancel = await request(server)
      .patch(`/orders/my-orders/${firstOrder.id}/cancel`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(foreignCancel.status).toBe(404);

    // Customers cannot use the admin login.
    const adminLoginAsCustomer = await request(server)
      .post('/auth/admin-login')
      .send({ email: customerA.email, password: customerA.password });
    expect(adminLoginAsCustomer.status).toBe(401);

    const forged = await request(server)
      .get('/orders')
      .set('Authorization', `Bearer ${tokenA}x`);
    expect(forged.status).toBe(401);
  });

  it('lets the admin find, progress and cancel the order with stock restore', async () => {
    const login = await request(server).post('/auth/admin-login').send(admin);
    expect(login.status).toBe(201);
    adminToken = (login.body as { accessToken: string }).accessToken;

    const list = await request(server)
      .get(`/orders?page=1&limit=5&search=${firstOrder.orderNumber}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ total: 1 });

    for (const status of ['CONFIRMED', 'PROCESSING']) {
      const update = await request(server)
        .patch(`/orders/${firstOrder.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status });
      expect(update.status).toBe(200);
    }

    // Once processing, the customer can no longer cancel.
    const lateCancel = await request(server)
      .patch(`/orders/my-orders/${firstOrder.id}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(lateCancel.status).toBe(400);

    const invalid = await request(server)
      .patch(`/orders/${firstOrder.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PENDING' });
    expect(invalid.status).toBe(400);

    const cancel = await request(server)
      .patch(`/orders/${firstOrder.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED' });
    expect(cancel.status).toBe(200);
    expect(await stockOf(productId)).toBe(5);

    // Repeating the cancellation must not restore stock twice.
    await request(server)
      .patch(`/orders/${firstOrder.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED' });
    expect(await stockOf(productId)).toBe(5);
  });

  it('delivers an order end to end and shows it in customer history', async () => {
    const placed = await placeOrder(tokenA, 1, 'XL');
    expect(placed.status).toBe(201);
    const orderId = (placed.body as OrderBody).id;

    for (const status of ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED']) {
      const update = await request(server)
        .patch(`/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status });
      expect(update.status).toBe(200);
    }

    const history = await request(server)
      .get('/orders/my-orders')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(history.status).toBe(200);
    const orders = history.body as OrderBody[];
    const delivered = orders.find((order) => order.id === orderId)!;
    expect(delivered.status).toBe('DELIVERED');
    expect(delivered.items[0].size).toBe('XL');
    // COD is not marked paid automatically.
    expect(delivered.payment.status).toBe('PENDING');
    expect(orders.find((order) => order.id === firstOrder.id)?.status).toBe(
      'CANCELLED',
    );
    expect(await stockOf(productId)).toBe(4);
  });

  it('admin uploads an image locally and creates a product with it', async () => {
    const upload = await request(server)
      .post('/products/upload-image')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', PNG, { filename: 'dress.png', contentType: 'image/png' });
    expect(upload.status).toBe(201);
    const { url } = upload.body as { url: string };
    expect(url).toMatch(
      /^http:\/\/localhost:3000\/uploads\/products\/[a-f0-9-]{36}\.png$/,
    );
    const storedFile = path.join(
      getUploadsDirectory(),
      new URL(url).pathname.replace(/^\/uploads\//, ''),
    );
    expect(existsSync(storedFile)).toBe(true);

    const served = await request(server).get(new URL(url).pathname);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');

    const spoofed = await request(server)
      .post('/products/upload-image')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'x.png',
        contentType: 'image/png',
      });
    expect(spoofed.status).toBe(400);

    const created = await request(server)
      .post('/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Flow Admin Dress ${run}`,
        description: 'Created through the admin API',
        price: 1999,
        category: 'Dresses',
        stock: 7,
        images: [{ url }],
      });
    expect(created.status).toBe(201);

    const fromDb = await prisma.product.findFirstOrThrow({
      where: { name: `Flow Admin Dress ${run}` },
      include: { images: true },
    });
    expect(fromDb.stock).toBe(7);
    expect(fromDb.images[0].url).toBe(url);

    const foreignUrl = await request(server)
      .post('/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Bad Image ${run}`,
        price: 10,
        category: 'Dresses',
        images: [{ url: 'http://evil.example/x.png' }],
      });
    expect(foreignUrl.status).toBe(400);
  });

  it('shows dashboard statistics and customer listing to the admin only', async () => {
    const dashboard = await request(server)
      .get('/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body).toMatchObject({ success: true });

    const customers = await request(server)
      .get(`/customers?page=1&search=${run}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(customers.status).toBe(200);
    const page = customers.body as { total: number; items: unknown[] };
    expect(page.total).toBe(2);
    expect(JSON.stringify(page.items)).not.toContain('passwordHash');
  });
});
