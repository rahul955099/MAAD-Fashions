/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return --
   Integration test over HTTP: response bodies are untyped JSON (any). */
// PART 3 FUNCTIONAL VERIFICATION (maad_local_test only).
// Run only through `npm run local:test:db`.
//
// Covers the workflows the other DB suites do not: duplicate registration,
// login errors that do not reveal which accounts exist, broken and expired
// tokens, suspended customers, pagination, out-of-stock products, one product
// in two sizes, checkout validation, cancellation after shipping, prices kept
// on old orders, product deletion, custom orders, contact messages, customer
// privacy, upload size limits, CORS, health endpoints, error responses and
// stock-ledger consistency. Every record is tagged with this run's id and the
// deletable ones are removed afterwards.
import { randomBytes } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';

if (
  process.env.RUN_DB_TESTS !== '1' ||
  new URL(process.env.DATABASE_URL ?? 'postgres://x/none').pathname !==
    '/maad_local_test'
) {
  throw new Error(
    'Functional verification tests must run through `npm run local:test:db`.',
  );
}

const previousMailProvider = process.env.MAIL_PROVIDER;
const previousFrontendUrl = process.env.FRONTEND_URL;
process.env.MAIL_PROVIDER = 'log';
// CORS reads the allowed origins when the app is configured.
process.env.FRONTEND_URL = 'http://localhost:5173';

/* eslint-disable @typescript-eslint/no-require-imports */
const { AppModule } =
  require('../../src/app.module') as typeof import('../../src/app.module');
const { configureApp } =
  require('../../src/app-setup') as typeof import('../../src/app-setup');
const { PrismaService } =
  require('../../src/prisma/prisma.service') as typeof import('../../src/prisma/prisma.service');
const { MailService } =
  require('../../src/mail/mail.service') as typeof import('../../src/mail/mail.service');
/* eslint-enable @typescript-eslint/no-require-imports */

const run = randomBytes(4).toString('hex');
const PASSWORD = 'Verify1Pass';
const IMAGE = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
// Fields that must never appear in any API response.
const SECRET_FIELDS = [
  'passwordHash',
  'resetPasswordToken',
  'passwordResetTokenHash',
  'tokenVersion',
];

type Json = Record<string, any>;

function expectNoSecrets(value: unknown) {
  const text = JSON.stringify(value);
  for (const field of SECRET_FIELDS) {
    expect(text).not.toContain(`"${field}"`);
  }
  expect(text).not.toMatch(/\$2[aby]\$\d\d\$/); // bcrypt hash
}

describe('Part 3 functional verification (maad_local_test)', () => {
  let app: INestApplication;
  let server: App;
  let prisma: InstanceType<typeof PrismaService>;
  let jwt: JwtService;
  const tokens: Record<string, string> = {};
  const ids: Record<string, number> = {};
  const products: Record<string, number> = {};
  const createdProductIds: number[] = [];

  const http = (
    method: 'get' | 'post' | 'patch' | 'delete',
    url: string,
    who?: string,
    body?: object,
  ) => {
    let req = request(server)[method](url);
    if (who) req = req.set('Authorization', `Bearer ${tokens[who]}`);
    return body === undefined ? req : req.send(body);
  };
  const stockOf = async (id: number) =>
    (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;
  const email = (who: string) => `verify-${who}-${run}@maad-test.invalid`;
  const customer = (who: string) => ({
    name: `Verify ${who}`,
    email: email(who),
    phone: '9876543210',
    address: '7 Test Lane',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500001',
  });
  const orderBody = (who: string, items: object[]) => ({
    customer: customer(who),
    items,
    paymentMethod: 'COD',
  });

  async function staffToken(label: string) {
    const user = await prisma.user.create({
      data: {
        name: `Verify ${label}`,
        email: email(label),
        passwordHash: 'not-a-login-hash',
        role: 'ADMIN',
      },
    });
    return jwt.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
      tv: user.tokenVersion,
    });
  }

  async function registerAndLogin(who: string) {
    await http('post', '/auth/register', undefined, {
      name: `Verify ${who}`,
      email: email(who),
      phone: '9876543210',
      password: PASSWORD,
    }).expect(201);
    const login = await http('post', '/auth/login', undefined, {
      email: email(who),
      password: PASSWORD,
    }).expect(201);
    tokens[who] = login.body.accessToken;
    ids[who] = login.body.user.id;
  }

  // PATCH /products/:id takes the whole product (as the admin form sends
  // it); stock is never part of an edit.
  async function editProduct(id: number, changes: object) {
    const current = (await http('get', `/products/${id}`)).body as Json;
    return http('patch', `/products/${id}`, 'super', {
      name: current.name,
      description: current.description,
      price: Number(current.price),
      category: current.category,
      images: [{ url: IMAGE }],
      ...changes,
    });
  }

  async function createProduct(key: string, body: object) {
    const res = await http('post', '/products', 'super', {
      description: `Verification product ${run}`,
      category: 'Dresses',
      images: [{ url: IMAGE }],
      ...body,
    }).expect(201);
    const id = Number(res.body.id);
    products[key] = id;
    createdProductIds.push(id);
    return res.body;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Rate limits are covered by unit tests and the live-API harness; here
      // many requests come from one address.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as App;
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService, { strict: false });
    expect(app.get(MailService).provider).toBe('log');

    // The Super Admin of the isolated test database (created by rbac suite
    // or the bootstrap script); a token is signed for it, its password is
    // never read or changed.
    const superAdmin = await prisma.user.findFirstOrThrow({
      where: { role: 'SUPER_ADMIN', email: { endsWith: '.invalid' } },
    });
    tokens.super = await jwt.signAsync({
      sub: superAdmin.id,
      email: superAdmin.email,
      role: superAdmin.role,
      tv: superAdmin.tokenVersion,
    });
    tokens.om = await staffToken('admin-orders');
    tokens.support = await staffToken('admin-support');

    await registerAndLogin('a');
    await registerAndLogin('b');

    await prisma.storeSettings.updateMany({
      where: { id: 1 },
      data: { acceptingOrders: true },
    });

    await createProduct('sized', {
      name: `Verify Sized Dress ${run}`,
      price: 1000,
      stock: 10,
      sizes: ['S', 'M'],
    });
    await createProduct('plain', {
      name: `Verify Free Saree ${run}`,
      category: 'Sarees',
      price: 2000,
      stock: 4,
      sizes: [],
    });
    await createProduct('empty', {
      name: `Verify Sold Out ${run}`,
      price: 500,
      stock: 0,
      sizes: [],
    });
  });

  afterAll(async () => {
    if (prisma) {
      // Only this run's records (run id in names, .invalid e-mails).
      await prisma.contactMessage.deleteMany({
        where: { email: { endsWith: `-${run}@maad-test.invalid` } },
      });
      await prisma.customOrder.deleteMany({
        where: { user: { email: { endsWith: `-${run}@maad-test.invalid` } } },
      });
      await prisma.customerAddress.deleteMany({
        where: { user: { email: { endsWith: `-${run}@maad-test.invalid` } } },
      });
      // Products without orders can go; ordered ones stay with their orders.
      await prisma.product.deleteMany({
        where: {
          id: { in: createdProductIds },
          name: { contains: run },
          orderItems: { none: {} },
        },
      });
    }
    await app?.close();
    if (previousMailProvider === undefined) delete process.env.MAIL_PROVIDER;
    else process.env.MAIL_PROVIDER = previousMailProvider;
    if (previousFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previousFrontendUrl;
  });

  // ------------------------------------------------------------------
  describe('authentication', () => {
    it('staff sessions last 12 hours, customers 7 days; staff logout ends every session', async () => {
      const lifetime = (token: string) => {
        const claims = jwt.decode<{ iat: number; exp: number }>(token);
        return claims.exp - claims.iat;
      };
      expect(lifetime(tokens.a)).toBe(7 * 24 * 3600);

      // A real staff account signing in twice (two devices).
      const bcrypt = await import('bcrypt');
      await prisma.user.create({
        data: {
          name: 'Verify logout staff',
          email: email('logout-staff'),
          passwordHash: await bcrypt.hash(PASSWORD, 4),
          role: 'ADMIN',
        },
      });
      const signIn = async () =>
        (
          await http('post', '/auth/admin-login', undefined, {
            email: email('logout-staff'),
            password: PASSWORD,
          }).expect(201)
        ).body.accessToken as string;
      const deviceOne = await signIn();
      const deviceTwo = await signIn();
      expect(lifetime(deviceOne)).toBe(12 * 3600);

      const asToken = (token: string) =>
        request(server).get('/auth/me').set('Authorization', `Bearer ${token}`);
      await asToken(deviceTwo).expect(200);

      const out = await request(server)
        .post('/auth/logout')
        .set('Authorization', `Bearer ${deviceOne}`)
        .expect(200);
      expect(out.body).toEqual({
        message: 'Signed out on all devices.',
        allDevices: true,
      });
      await asToken(deviceOne).expect(401);
      await asToken(deviceTwo).expect(401);

      // Customers: logout does not revoke anything on the server.
      const customerOut = await http('post', '/auth/logout', 'a').expect(200);
      expect(customerOut.body.allDevices).toBe(false);
      await http('get', '/auth/me', 'a').expect(200);

      await request(server).post('/auth/logout').expect(401);
    });

    it('refuses a second account for the same e-mail, in any letter case', async () => {
      for (const address of [email('a'), email('a').toUpperCase()]) {
        const res = await http('post', '/auth/register', undefined, {
          name: 'Duplicate',
          email: address,
          password: PASSWORD,
        });
        expect(res.status).toBe(409);
      }
      expect(
        await prisma.user.count({
          where: { email: { equals: email('a'), mode: 'insensitive' } },
        }),
      ).toBe(1);
    });

    it('validates registration input', async () => {
      for (const body of [
        { name: 'X', email: 'not-an-email', password: PASSWORD },
        { name: 'X', email: email('weak'), password: 'short' },
        { name: '', email: email('noname'), password: PASSWORD },
        { name: 'X', email: email('admin'), password: PASSWORD, role: 'ADMIN' },
      ]) {
        expect(
          (await http('post', '/auth/register', undefined, body)).status,
        ).toBe(400);
      }
      expect(
        await prisma.user.count({
          where: {
            email: { contains: run },
            role: { not: 'CUSTOMER' },
            name: 'X',
          },
        }),
      ).toBe(0);
    });

    it('answers wrong password and unknown e-mail identically', async () => {
      const wrong = await http('post', '/auth/login', undefined, {
        email: email('a'),
        password: 'Wrong1Password',
      });
      const unknown = await http('post', '/auth/login', undefined, {
        email: email('nobody'),
        password: 'Wrong1Password',
      });
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body.message).toBe(unknown.body.message);
    });

    it('returns the profile without secrets for a valid token', async () => {
      const me = await http('get', '/auth/me', 'a').expect(200);
      expect(me.body.email).toBe(email('a'));
      expectNoSecrets(me.body);
    });

    it('rejects missing, malformed, forged and expired tokens', async () => {
      const forged = jwt.sign(
        { sub: ids.a, email: email('a'), role: 'CUSTOMER', tv: 0 },
        { secret: 'not-the-server-secret' },
      );
      const expired = jwt.sign(
        { sub: ids.a, email: email('a'), role: 'CUSTOMER', tv: 0 },
        { expiresIn: -10 },
      );
      const forRemovedUser = jwt.sign({
        sub: 2_000_000_000,
        email: 'gone@maad-test.invalid',
        role: 'CUSTOMER',
        tv: 0,
      });
      for (const header of [
        undefined,
        'Bearer',
        'Basic abc',
        'Bearer not.a.jwt',
        `Bearer ${forged}`,
        `Bearer ${expired}`,
        `Bearer ${forRemovedUser}`,
      ]) {
        let req = request(server).get('/auth/me');
        if (header) req = req.set('Authorization', header);
        const res = await req;
        expect(res.status).toBe(401);
        expect(JSON.stringify(res.body)).not.toMatch(
          /stack|prisma|jwt malformed/i,
        );
      }
    });

    it('a token claiming ADMIN for a customer gets no admin access', async () => {
      const lying = jwt.sign({
        sub: ids.a,
        email: email('a'),
        role: 'SUPER_ADMIN',
        tv: 0,
      });
      const res = await request(server)
        .get('/admin/dashboard')
        .set('Authorization', `Bearer ${lying}`);
      expect(res.status).toBe(403);
    });

    it('a suspended customer cannot sign in or keep using a session', async () => {
      await registerAndLogin('suspended');
      await prisma.user.update({
        where: { id: ids.suspended },
        data: { isActive: false },
      });
      expect((await http('get', '/auth/me', 'suspended')).status).toBe(401);
      expect((await http('get', '/orders/my-orders', 'suspended')).status).toBe(
        401,
      );
      const login = await http('post', '/auth/login', undefined, {
        email: email('suspended'),
        password: PASSWORD,
      });
      expect([401, 403]).toContain(login.status);
      expect(login.body.accessToken).toBeUndefined();
    });
  });

  // ------------------------------------------------------------------
  describe('catalogue', () => {
    it('paginates the product list and rejects invalid paging', async () => {
      const page = await http('get', '/products?page=1&limit=2').expect(200);
      expect(page.body.items).toHaveLength(2);
      expect(page.body).toMatchObject({ page: 1, limit: 2 });
      expect(page.body.totalPages).toBe(Math.ceil(page.body.total / 2));

      const second = await http('get', '/products?page=2&limit=2').expect(200);
      const firstIds = page.body.items.map((p: Json) => p.id);
      expect(second.body.items.some((p: Json) => firstIds.includes(p.id))).toBe(
        false,
      );

      for (const query of ['page=0', 'limit=1000', 'page=abc', 'limit=-1']) {
        expect((await http('get', `/products?${query}`)).status).toBe(400);
      }
    });

    it('treats search text as data, never as SQL', async () => {
      for (const search of [
        "' OR 1=1 --",
        '"; DROP TABLE "Product"; --',
        '%',
        '_',
      ]) {
        const res = await http(
          'get',
          `/products?search=${encodeURIComponent(search)}&limit=5`,
        );
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body.items)).toBe(true);
      }
      expect(await prisma.product.count()).toBeGreaterThan(0);
    });

    it('returns 400 for a non-numeric id and 404 for a missing product, without internals', async () => {
      const bad = await http('get', '/products/abc');
      const missing = await http('get', '/products/2000000000');
      expect(bad.status).toBe(400);
      expect(missing.status).toBe(404);
      for (const res of [bad, missing]) {
        expect(JSON.stringify(res.body)).not.toMatch(/stack|prisma|at \w+ \(/i);
      }
    });

    it('shows each product with its own sizes', async () => {
      const sized = await http('get', `/products/${products.sized}`).expect(
        200,
      );
      const plain = await http('get', `/products/${products.plain}`).expect(
        200,
      );
      expect(sized.body.sizes).toEqual(['S', 'M']);
      expect(plain.body.sizes).toEqual([]);
    });
  });

  // ------------------------------------------------------------------
  describe('checkout', () => {
    it('refuses an empty cart and invalid delivery details', async () => {
      expect(
        (await http('post', '/orders', 'a', orderBody('a', []))).status,
      ).toBe(400);
      for (const change of [
        { pincode: '12' },
        { phone: 'abc' },
        { email: 'nope' },
        { address: '' },
      ]) {
        const res = await http('post', '/orders', 'a', {
          customer: { ...customer('a'), ...change },
          items: [{ id: products.sized, quantity: 1, size: 'S' }],
          paymentMethod: 'COD',
        });
        expect(res.status).toBe(400);
      }
      expect(await stockOf(products.sized)).toBe(10);
    });

    it('refuses online payment methods (COD only)', async () => {
      for (const paymentMethod of ['UPI', 'CARD', 'ONLINE']) {
        const res = await http('post', '/orders', 'a', {
          ...orderBody('a', [{ id: products.sized, quantity: 1, size: 'S' }]),
          paymentMethod,
        });
        expect(res.status).toBe(400);
      }
      expect(await stockOf(products.sized)).toBe(10);
    });

    it('refuses an out-of-stock product and quotes it as unavailable', async () => {
      const quote = await http('post', '/orders/quote', undefined, {
        items: [{ id: products.empty, quantity: 1 }],
      }).expect(200);
      expect(quote.body.items[0]).toMatchObject({
        available: false,
        issue: 'Out of stock.',
      });
      expect(
        (
          await http(
            'post',
            '/orders',
            'a',
            orderBody('a', [{ id: products.empty, quantity: 1 }]),
          )
        ).status,
      ).toBe(400);
      expect(await stockOf(products.empty)).toBe(0);
    });

    it('stores one product in two sizes as two lines and deducts stock once per unit', async () => {
      const res = await http(
        'post',
        '/orders',
        'a',
        orderBody('a', [
          { id: products.sized, quantity: 2, size: 'S' },
          { id: products.sized, quantity: 1, size: 'm' },
          { id: products.plain, quantity: 1 },
        ]),
      ).expect(201);
      ids.twoSizeOrder = res.body.id ?? res.body.order?.id;

      const order = await prisma.order.findUniqueOrThrow({
        where: { id: ids.twoSizeOrder },
        include: { items: true },
      });
      const lines = order.items
        .map((i) => `${i.productId}:${i.size}:${i.quantity}`)
        .sort();
      expect(lines).toEqual(
        [
          `${products.sized}:S:2`,
          `${products.sized}:M:1`,
          `${products.plain}:null:1`,
        ].sort(),
      );
      expect(
        res.body.paymentMethod ?? res.body.order?.paymentMethod ?? 'COD',
      ).toBe('COD');
      expect(Number(order.totalAmount)).toBe(2 * 1000 + 1000 + 2000);
      expect(await stockOf(products.sized)).toBe(7);
      expect(await stockOf(products.plain)).toBe(3);
    });

    it('never sells more than the stock across sizes', async () => {
      const res = await http(
        'post',
        '/orders',
        'b',
        orderBody('b', [
          { id: products.sized, quantity: 4, size: 'S' },
          { id: products.sized, quantity: 4, size: 'M' },
        ]),
      );
      expect(res.status).toBe(400);
      expect(await stockOf(products.sized)).toBe(7);
    });

    it('keeps the price paid on old orders after a price change', async () => {
      expect((await editProduct(products.sized, { price: 1500 })).status).toBe(
        200,
      );
      const mine = await http('get', '/orders/my-orders', 'a').expect(200);
      const order = mine.body.find((o: Json) => o.id === ids.twoSizeOrder);
      const line = order.items.find(
        (i: Json) => i.productId === products.sized && i.size === 'S',
      );
      expect(Number(line.price)).toBe(1000);
      expect(Number(order.totalAmount)).toBe(5000);
      expectNoSecrets(mine.body);
    });
  });

  // ------------------------------------------------------------------
  describe('order management', () => {
    it('a customer cannot cancel once the order has shipped; stock is untouched', async () => {
      for (const status of ['CONFIRMED', 'PROCESSING', 'SHIPPED']) {
        await http('patch', `/orders/${ids.twoSizeOrder}/status`, 'om', {
          status,
        }).expect(200);
      }
      const before = await stockOf(products.sized);
      const res = await http(
        'patch',
        `/orders/my-orders/${ids.twoSizeOrder}/cancel`,
        'a',
      );
      expect([400, 409]).toContain(res.status);
      expect(await stockOf(products.sized)).toBe(before);
      const order = await prisma.order.findUniqueOrThrow({
        where: { id: ids.twoSizeOrder },
      });
      expect(order.status).toBe('SHIPPED');
    });

    it('staff cannot move an order backwards or cancel it after shipping', async () => {
      for (const status of [
        'PENDING',
        'CONFIRMED',
        'CANCELLED',
        'NOT_A_STATUS',
      ]) {
        const res = await http(
          'patch',
          `/orders/${ids.twoSizeOrder}/status`,
          'om',
          { status },
        );
        expect(res.status).toBe(400);
      }
      await http('patch', `/orders/${ids.twoSizeOrder}/status`, 'om', {
        status: 'DELIVERED',
      }).expect(200);
    });

    it('finds orders by number and by status, staff only', async () => {
      const order = await prisma.order.findUniqueOrThrow({
        where: { id: ids.twoSizeOrder },
      });
      const found = await http(
        'get',
        `/orders?search=${encodeURIComponent(order.orderNumber)}&page=1&limit=10`,
        'om',
      ).expect(200);
      expect(found.body.items.map((o: Json) => o.id)).toEqual([
        ids.twoSizeOrder,
      ]);
      const delivered = await http(
        'get',
        '/orders?status=DELIVERED&page=1&limit=100',
        'om',
      ).expect(200);
      expect(
        delivered.body.items.every((o: Json) => o.status === 'DELIVERED'),
      ).toBe(true);
      expect((await http('get', '/orders', 'a')).status).toBe(403);
      expectNoSecrets(found.body);
    });

    it('keeps a stock ledger that matches every product of this run', async () => {
      // There is no "opening stock" movement: the chain starts at the stock
      // the product was created with.
      const opening: Record<string, number> = { sized: 10, plain: 4, empty: 0 };
      for (const [key, openingStock] of Object.entries(opening)) {
        const product = await prisma.product.findUniqueOrThrow({
          where: { id: products[key] },
        });
        const moves = await prisma.stockMovement.findMany({
          where: { productId: products[key] },
          orderBy: { id: 'asc' },
        });
        let running = openingStock;
        for (const move of moves) {
          expect(move.previousStock).toBe(running);
          expect(move.resultingStock).toBe(
            move.previousStock + move.quantityChange,
          );
          expect(move.resultingStock).toBeGreaterThanOrEqual(0);
          running = move.resultingStock;
        }
        expect(running).toBe(product.stock);
      }
      // Orders of this run moved stock: one ORDER_PLACED per product line.
      expect(
        await prisma.stockMovement.count({
          where: { productId: products.sized, type: 'ORDER_PLACED' },
        }),
      ).toBeGreaterThan(0);
    });
  });

  // ------------------------------------------------------------------
  describe('admin catalogue', () => {
    it('archives instead of deleting a product that has orders', async () => {
      const res = await http('delete', `/products/${products.sized}`, 'super');
      expect(res.status).toBe(409);
      expect(
        await prisma.product.count({ where: { id: products.sized } }),
      ).toBe(1);

      const spare = await createProduct('spare', {
        name: `Verify Spare ${run}`,
        price: 100,
        stock: 1,
      });
      await http('delete', `/products/${spare.id}`, 'super').expect(200);
      expect(await prisma.product.count({ where: { id: spare.id } })).toBe(0);
      expect(
        await prisma.stockMovement.count({ where: { productId: spare.id } }),
      ).toBe(0);
    });

    it('edits sizes and refuses invalid ones', async () => {
      expect(
        (await editProduct(products.plain, { sizes: ['Free Size'] })).status,
      ).toBe(200);
      expect(
        (
          await prisma.product.findUniqueOrThrow({
            where: { id: products.plain },
          })
        ).sizes,
      ).toEqual(['Free Size']);
      for (const sizes of [
        ['<b>'],
        [''],
        'M',
        Array.from({ length: 13 }, (_, i) => `S${i}`),
      ]) {
        expect(
          (
            await editProduct(products.plain, {
              sizes,
            })
          ).status,
        ).toBe(400);
      }
    });

    it('refuses an image over the 5 MB limit', async () => {
      const big = Buffer.alloc(5 * 1024 * 1024 + 10, 0);
      big.write('\x89PNG\r\n\x1a\n', 0, 'binary');
      const res = await request(server)
        .post('/products/upload-image')
        .set('Authorization', `Bearer ${tokens.super}`)
        .attach('file', big, { filename: 'big.png', contentType: 'image/png' });
      expect(res.status).toBe(413);
    });
  });

  // ------------------------------------------------------------------
  describe('custom orders', () => {
    it('customers create and see only their own; staff manage them', async () => {
      const created = await http('post', '/custom-orders', 'a', {
        description: `Lehenga for a wedding ${run}`,
        dressType: 'Lehenga',
        size: 'M',
        budget: 5000,
      }).expect(201);
      ids.custom = created.body.id;

      const mineA = await http('get', '/custom-orders/my-orders', 'a').expect(
        200,
      );
      const mineB = await http('get', '/custom-orders/my-orders', 'b').expect(
        200,
      );
      expect(mineA.body.map((o: Json) => o.id)).toContain(ids.custom);
      expect(mineB.body.map((o: Json) => o.id)).not.toContain(ids.custom);

      expect(
        (await http('get', `/custom-orders/${ids.custom}`, 'b')).status,
      ).toBe(403);
      expect(
        (
          await http('patch', `/custom-orders/${ids.custom}/status`, 'a', {
            status: 'ACCEPTED',
          })
        ).status,
      ).toBe(403);

      const list = await http('get', '/custom-orders', 'om').expect(200);
      expect(list.body.map((o: Json) => o.id)).toContain(ids.custom);
      expectNoSecrets(list.body);

      await http('patch', `/custom-orders/${ids.custom}/status`, 'om', {
        status: 'REVIEWING',
      }).expect(200);
      expect(
        (
          await http('patch', `/custom-orders/${ids.custom}/status`, 'om', {
            status: 'SHIPPED',
          })
        ).status,
      ).toBe(400);
    });

    it('records custom order status changes in the audit log', async () => {
      await http('patch', `/custom-orders/${ids.custom}/status`, 'om', {
        status: 'ACCEPTED',
      }).expect(200);
      const entry = await prisma.adminActivityLog.findFirst({
        where: { targetType: 'CustomOrder', targetId: String(ids.custom) },
        orderBy: { id: 'desc' },
      });
      expect(entry).not.toBeNull();
      expect(entry?.action).toBe('CUSTOM_ORDER_STATUS_UPDATED');
      expect(JSON.stringify(entry?.details)).toContain('ACCEPTED');
    });

    it('follows the approved status rules; Completed is final', async () => {
      const move = (status: string) =>
        http('patch', `/custom-orders/${ids.custom}/status`, 'om', { status });

      // ACCEPTED (from the previous test): skipping a step is refused.
      expect((await move('COMPLETED')).status).toBe(400);
      expect((await move('PENDING')).status).toBe(400);
      await move('IN_PROGRESS').expect(200);
      await move('COMPLETED').expect(200);

      for (const status of ['PENDING', 'REVIEWING', 'CANCELLED']) {
        const refused = await move(status);
        expect(refused.status).toBe(400);
        expect(JSON.stringify(refused.body)).toContain('cannot move from');
      }
      const row = await prisma.customOrder.findUnique({
        where: { id: ids.custom },
      });
      expect(row?.status).toBe('COMPLETED');
    });
  });

  // ------------------------------------------------------------------
  describe('contact messages and customers', () => {
    it('accepts valid public messages, refuses invalid ones, and only support staff read them', async () => {
      await http('post', '/contact', undefined, {
        name: 'Visitor',
        email: email('visitor'),
        message: `<script>alert(1)</script> question ${run}`,
      }).expect(201);
      for (const body of [
        { name: 'V', email: 'bad', message: 'hi' },
        { name: 'V', email: email('visitor'), message: '' },
        { name: 'V', email: email('visitor'), message: 'x'.repeat(5001) },
      ]) {
        expect((await http('post', '/contact', undefined, body)).status).toBe(
          400,
        );
      }
      expect((await http('get', '/contact')).status).toBe(401);
      expect((await http('get', '/contact', 'a')).status).toBe(403);
      // Every administrator handles customer messages (no per-person scopes).
      expect((await http('get', '/contact', 'om')).status).toBe(200);

      const list = await http('get', '/contact', 'support').expect(200);
      const items = Array.isArray(list.body) ? list.body : list.body.items;
      const mine = items.find((m: Json) => m.email === email('visitor'));
      // Stored as plain text; the admin UI renders it escaped (no v-html).
      expect(mine.message).toContain('<script>');
      await http('delete', `/contact/${mine.id}`, 'support').expect(200);
    });

    it('lists customers to permitted staff without secrets', async () => {
      const list = await http(
        'get',
        `/customers?search=${run}&page=1&limit=50`,
        'support',
      );
      expect([200, 403]).toContain(list.status);
      const listBySuper = await http(
        'get',
        `/customers?search=${run}&page=1&limit=50`,
        'super',
      ).expect(200);
      expectNoSecrets(listBySuper.body);
      const detail = await http('get', `/customers/${ids.a}`, 'super').expect(
        200,
      );
      expectNoSecrets(detail.body);
      expect((await http('get', `/customers/${ids.a}`, 'b')).status).toBe(403);
    });
  });

  // ------------------------------------------------------------------
  describe('platform', () => {
    it('serves the health endpoints without internal details', async () => {
      for (const path of ['/health/live', '/health/ready', '/health']) {
        const res = await http('get', path).expect(200);
        const text = JSON.stringify(res.body);
        expect(text).not.toMatch(
          /postgres(ql)?:\/\/|redis:\/\/|password|127\.0\.0\.1|5437|6380/i,
        );
      }
    });

    it('allows CORS only for the configured storefront origin', async () => {
      const allowed = await request(server)
        .get('/products?limit=1&page=1')
        .set('Origin', 'http://localhost:5173');
      expect(allowed.headers['access-control-allow-origin']).toBe(
        'http://localhost:5173',
      );

      const evil = await request(server)
        .get('/products?limit=1&page=1')
        .set('Origin', 'https://evil.example');
      expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('rejects unknown body fields instead of saving them', async () => {
      const res = await http('patch', '/auth/me', 'a', {
        name: 'Ok',
        role: 'SUPER_ADMIN',
      });
      expect(res.status).toBe(400);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: ids.a } })).role,
      ).toBe('CUSTOMER');
    });
  });

  // ------------------------------------------------------------------
  describe('database consistency', () => {
    it('has the product sizes column and no negative stock anywhere', async () => {
      const column = await prisma.$queryRaw<Array<{ data_type: string }>>`
        SELECT data_type FROM information_schema.columns
        WHERE table_name = 'Product' AND column_name = 'sizes'`;
      expect(column[0]?.data_type).toBe('ARRAY');
      const applied = await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*)::bigint AS n FROM "_prisma_migrations"
        WHERE migration_name = '20261203120000_add_product_sizes' AND finished_at IS NOT NULL`;
      expect(Number(applied[0].n)).toBe(1);
      expect(await prisma.product.count({ where: { stock: { lt: 0 } } })).toBe(
        0,
      );
    });

    it('has no orphaned rows', async () => {
      const orphans = await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT
          (SELECT count(*) FROM "OrderItem" i LEFT JOIN "Order" o ON o.id = i."orderId" WHERE o.id IS NULL)
        + (SELECT count(*) FROM "OrderItem" i LEFT JOIN "Product" p ON p.id = i."productId" WHERE p.id IS NULL)
        + (SELECT count(*) FROM "StockMovement" m LEFT JOIN "Product" p ON p.id = m."productId" WHERE p.id IS NULL)
        + (SELECT count(*) FROM "Order" o LEFT JOIN "User" u ON u.id = o."userId" WHERE o."userId" IS NOT NULL AND u.id IS NULL)
          AS n`;
      expect(Number(orphans[0].n)).toBe(0);
    });

    it('every order line for a product with sizes stored one of its sizes or none at all', async () => {
      const bad = await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*)::bigint AS n FROM "OrderItem" i
        JOIN "Order" o ON o.id = i."orderId"
        WHERE o."orderNumber" IS NOT NULL AND i."productId" = ${products.sized}
          AND NOT (i.size = ANY (ARRAY['S','M']))`;
      expect(Number(bad[0].n)).toBe(0);
    });
  });
});
