/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return --
   Integration test over HTTP: response bodies are untyped JSON (any). */
// CUSTOMER FEATURES + SECURITY INTEGRATION TESTS (reference parity work).
// Run only through `npm run local:test:db` (isolated maad_local_test database).
//
// Customers register and sign in through the real endpoints (bcrypt, JWT,
// tokenVersion). The e-mail provider is the development `log` provider, so
// the reset link and order e-mails are read from its in-memory outbox.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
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
    'Customer feature tests must run through `npm run local:test:db`.',
  );
}

const previousMailProvider = process.env.MAIL_PROVIDER;
process.env.MAIL_PROVIDER = 'log';

// Imported after MAIL_PROVIDER is set (MailService reads it on creation).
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
const SUPER_EMAIL = 'super-admin@maad-test.invalid';
const PASSWORD = 'Customer1Pass';
const IMAGE = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';

type Json = Record<string, any>;

describe('Customer features and security (maad_local_test)', () => {
  let app: INestApplication;
  let server: App;
  let prisma: InstanceType<typeof PrismaService>;
  let mail: InstanceType<typeof MailService>;
  let jwt: JwtService;
  const tokens: Record<string, string> = {};
  const ids: Record<string, number> = {};
  const products: Record<string, number> = {};

  const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
  const http = (
    method: 'get' | 'post' | 'patch' | 'delete',
    url: string,
    who?: string,
    body?: object,
  ) => {
    let req = request(server)[method](url);
    if (who) req = req.set(as(who));
    return body === undefined ? req : req.send(body);
  };
  const stockOf = async (id: number) =>
    (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;
  const customerDetails = {
    name: 'Parity Customer',
    email: `parity-a-${run}@maad-test.invalid`,
    phone: '9876543210',
    address: '12 Temple Street',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500001',
  };
  const orderBody = (items: object[], extra: object = {}) => ({
    customer: customerDetails,
    items,
    paymentMethod: 'COD',
    ...extra,
  });

  async function registerAndLogin(who: string, email: string) {
    await http('post', '/auth/register', undefined, {
      name: `Parity ${who}`,
      email,
      phone: '9876543210',
      password: PASSWORD,
    }).expect(201);
    const login = await http('post', '/auth/login', undefined, {
      email,
      password: PASSWORD,
    }).expect(201);
    tokens[who] = login.body.accessToken;
    ids[who] = login.body.user.id;
    expect(login.body.user).not.toHaveProperty('passwordHash');
  }

  async function createProduct(key: string, body: object) {
    const res = await http('post', '/products', 'super', {
      description: `Parity test product ${run}`,
      category: 'Dresses',
      images: [{ url: IMAGE }],
      ...body,
    }).expect(201);
    products[key] = res.body.id;
    return res.body;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      // Many sign-ins and reset requests come from one address here; the real
      // limit (5 per minute, shared through Redis) would turn them into 429s.
      // Rate limiting itself is covered by the unit tests and is unchanged.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as App;
    prisma = app.get(PrismaService);
    mail = app.get(MailService);
    jwt = app.get(JwtService, { strict: false });
    expect(mail.provider).toBe('log');

    let superAdmin = await prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
    });
    if (!superAdmin) {
      execFileSync(
        process.execPath,
        [
          path.join(__dirname, '../../scripts/bootstrap-super-admin.cjs'),
          '--email',
          SUPER_EMAIL,
        ],
        { env: process.env, stdio: 'ignore' },
      );
      superAdmin = await prisma.user.findFirstOrThrow({
        where: { role: 'SUPER_ADMIN' },
      });
    }
    tokens.super = await jwt.signAsync({
      sub: superAdmin.id,
      email: superAdmin.email,
      role: superAdmin.role,
      tv: superAdmin.tokenVersion,
    });

    const om = await prisma.user.create({
      data: {
        name: 'Parity OM',
        email: `parity-om-${run}@maad-test.invalid`,
        passwordHash: 'not-a-login-hash',
        role: 'ORDER_MANAGER',
      },
    });
    tokens.om = await jwt.signAsync({
      sub: om.id,
      email: om.email,
      role: om.role,
      tv: om.tokenVersion,
    });
    ids.om = om.id;

    await registerAndLogin('a', customerDetails.email);
    await registerAndLogin('b', `parity-b-${run}@maad-test.invalid`);

    // Orders must be accepted for the checkout tests.
    await prisma.storeSettings.updateMany({
      where: { id: 1 },
      data: { acceptingOrders: true },
    });

    await createProduct('silk', {
      name: `Parity Silk Saree ${run}`,
      teluguName: 'పట్టు చీర',
      price: 2500,
      stock: 10,
    });
    await createProduct('cotton', {
      name: `Parity Cotton Dress ${run}`,
      price: 900,
      stock: 10,
    });
    await createProduct('draft', {
      name: `Parity Draft Dress ${run}`,
      price: 1500,
      stock: 5,
      status: 'Draft',
    });
  });

  afterAll(async () => {
    // The hidden fixture would change dashboard figures other suites check
    // (they compare active products with all products); it has no orders.
    if (prisma && products.draft) {
      await prisma.product.deleteMany({
        where: { id: products.draft, orderItems: { none: {} } },
      });
    }
    await app?.close();
    if (previousMailProvider === undefined) delete process.env.MAIL_PROVIDER;
    else process.env.MAIL_PROVIDER = previousMailProvider;
  });

  // ------------------------------------------------------------------
  describe('catalogue search, sort and Telugu names', () => {
    it('searches real products, never returns drafts, and matches Telugu names', async () => {
      const res = await http('get', `/products?search=${run}`).expect(200);
      const names = res.body.map((p: Json) => p.name);
      expect(names).toEqual(
        expect.arrayContaining([
          `Parity Silk Saree ${run}`,
          `Parity Cotton Dress ${run}`,
        ]),
      );
      expect(names).not.toContain(`Parity Draft Dress ${run}`);

      const telugu = await http(
        'get',
        `/products?search=${encodeURIComponent('పట్టు')}`,
      ).expect(200);
      expect(telugu.body.map((p: Json) => p.id)).toContain(products.silk);
    });

    it('sorts by price and rejects unknown sort values', async () => {
      const asc = await http(
        'get',
        `/products?search=${run}&sort=price_asc`,
      ).expect(200);
      const prices = asc.body.map((p: Json) => Number(p.price));
      expect(prices).toEqual([...prices].sort((x, y) => x - y));

      const paged = await http(
        'get',
        `/products?search=${run}&sort=price_desc&page=1&limit=1`,
      ).expect(200);
      expect(paged.body.items[0].id).toBe(products.silk);
      expect(paged.body.total).toBe(2);

      await http('get', '/products?sort=createdAt').expect(400);
    });

    it('validates, keeps and clears the Telugu product name', async () => {
      await http('post', '/products', 'super', {
        name: `Bad Telugu ${run}`,
        teluguName: 'Pattu Cheera',
        price: 100,
        category: 'Dresses',
        images: [{ url: IMAGE }],
      }).expect(400);

      const base = {
        name: `Parity Silk Saree ${run}`,
        price: 2500,
        category: 'Dresses',
      };
      // Omitted: unchanged.
      let res = await http(
        'patch',
        `/products/${products.silk}`,
        'super',
        base,
      ).expect(200);
      expect(res.body.teluguName).toBe('పట్టు చీర');
      // Stock is still refused on edit (stock API hardening).
      await http('patch', `/products/${products.silk}`, 'super', {
        ...base,
        stock: 99,
      }).expect(400);
      // Null clears it; a new Telugu value is stored.
      res = await http('patch', `/products/${products.silk}`, 'super', {
        ...base,
        teluguName: null,
      }).expect(200);
      expect(res.body.teluguName).toBeNull();
      res = await http('patch', `/products/${products.silk}`, 'super', {
        ...base,
        teluguName: 'పట్టు చీర',
      }).expect(200);
      expect(res.body.teluguName).toBe('పట్టు చీర');
      expect(await stockOf(products.silk)).toBe(10);
    });
  });

  // ------------------------------------------------------------------
  describe('wishlist stored per customer', () => {
    it('requires sign-in', async () => {
      await http('get', '/wishlist').expect(401);
      await http('post', '/wishlist', undefined, {
        productId: products.silk,
      }).expect(401);
    });

    it('adds without duplicates, refuses hidden products and merges a device list', async () => {
      await http('post', '/wishlist', 'a', { productId: products.silk }).expect(
        200,
      );
      const again = await http('post', '/wishlist', 'a', {
        productId: products.silk,
      }).expect(200);
      expect(again.body.items).toHaveLength(1);
      expect(
        await prisma.wishlistItem.count({
          where: { userId: ids.a, productId: products.silk },
        }),
      ).toBe(1);

      await http('post', '/wishlist', 'a', {
        productId: products.draft,
      }).expect(404);
      await http('post', '/wishlist', 'a', { productId: 'abc' }).expect(400);
      await http('post', '/wishlist', 'a', {
        productId: products.silk,
        userId: ids.b,
      }).expect(400);

      const merged = await http('post', '/wishlist/merge', 'a', {
        productIds: [
          products.silk,
          products.cotton,
          products.draft,
          2147483000,
        ],
      }).expect(200);
      expect(merged.body.items.map((i: Json) => i.productId).sort()).toEqual(
        [products.silk, products.cotton].sort(),
      );
    });

    it('keeps every customer list private', async () => {
      const b = await http('get', '/wishlist', 'b').expect(200);
      expect(b.body.items).toEqual([]);
      // B removing A's product only touches B's (empty) list.
      await http('delete', `/wishlist/${products.silk}`, 'b').expect(200);
      expect(
        await prisma.wishlistItem.count({ where: { userId: ids.a } }),
      ).toBe(2);
    });

    it('marks hidden products unavailable and removes items', async () => {
      await prisma.product.update({
        where: { id: products.cotton },
        data: { isActive: false },
      });
      try {
        const list = await http('get', '/wishlist', 'a').expect(200);
        const cotton = list.body.items.find(
          (i: Json) => i.productId === products.cotton,
        );
        expect(cotton.available).toBe(false);
      } finally {
        await prisma.product.update({
          where: { id: products.cotton },
          data: { isActive: true },
        });
      }
      const after = await http(
        'delete',
        `/wishlist/${products.cotton}`,
        'a',
      ).expect(200);
      expect(after.body.items.map((i: Json) => i.productId)).toEqual([
        products.silk,
      ]);
    });

    it('drops wishlist rows when a product is deleted', async () => {
      const temp = await createProduct('temp', {
        name: `Parity Temp ${run}`,
        price: 10,
        stock: 1,
      });
      await http('post', '/wishlist', 'b', { productId: temp.id }).expect(200);
      await http('delete', `/products/${temp.id}`, 'super').expect(200);
      expect(
        await prisma.wishlistItem.count({ where: { productId: temp.id } }),
      ).toBe(0);
    });
  });

  // ------------------------------------------------------------------
  describe('saved addresses', () => {
    const address = {
      fullName: 'Parity Customer',
      phone: '9876543210',
      address: '12 Temple Street',
      city: 'Hyderabad',
      state: 'Telangana',
      postalCode: '500001',
    };

    it('creates, validates and keeps exactly one default', async () => {
      await http('get', '/account/addresses').expect(401);
      await http('post', '/account/addresses', 'a', {
        ...address,
        postalCode: '05001',
      }).expect(400);
      await http('post', '/account/addresses', 'a', {
        ...address,
        phone: '12345',
      }).expect(400);
      await http('post', '/account/addresses', 'a', {
        ...address,
        userId: ids.b,
      }).expect(400);

      const home = await http('post', '/account/addresses', 'a', {
        ...address,
        label: 'Home',
      }).expect(201);
      expect(home.body.isDefault).toBe(true);
      ids.home = home.body.id;

      const office = await http('post', '/account/addresses', 'a', {
        ...address,
        label: 'Office',
        address: '4 Hitech City',
        isDefault: true,
      }).expect(201);
      ids.office = office.body.id;

      const list = await http('get', '/account/addresses', 'a').expect(200);
      expect(list.body.filter((x: Json) => x.isDefault)).toHaveLength(1);
      expect(list.body[0].id).toBe(ids.office);
    });

    it("answers 404 for another customer's address", async () => {
      await http('patch', `/account/addresses/${ids.home}`, 'b', {
        city: 'Elsewhere',
      }).expect(404);
      await http('delete', `/account/addresses/${ids.home}`, 'b').expect(404);
      expect(
        (
          await prisma.customerAddress.findUniqueOrThrow({
            where: { id: ids.home },
          })
        ).city,
      ).toBe('Hyderabad');
    });

    it('promotes another address when the default is deleted', async () => {
      await http('delete', `/account/addresses/${ids.office}`, 'a').expect(200);
      const list = await http('get', '/account/addresses', 'a').expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({ id: ids.home, isDefault: true });
    });

    it('limits a customer to 10 addresses', async () => {
      for (let i = 0; i < 9; i += 1) {
        await http('post', '/account/addresses', 'b', address).expect(201);
      }
      await http('post', '/account/addresses', 'b', address).expect(201);
      await http('post', '/account/addresses', 'b', address).expect(400);
    });

    it('refuses an invalid PIN code at the database level too', async () => {
      await expect(
        prisma.$executeRawUnsafe(
          `INSERT INTO "CustomerAddress" ("userId","fullName","phone","address","city","state","postalCode","updatedAt") VALUES ($1,'x','9876543210','x','x','x','ABC',now())`,
          ids.a,
        ),
      ).rejects.toThrow();
    });
  });

  // ------------------------------------------------------------------
  describe('COD checkout: duplicates, prices and ownership', () => {
    it('places one order for repeated and parallel submissions with the same key', async () => {
      const before = await stockOf(products.silk);
      const key = `parity-${run}-aaaaaaaaaaaa`;
      const body = orderBody([{ id: products.silk, quantity: 2 }], {
        idempotencyKey: key,
      });

      const first = await http('post', '/orders', 'a', body).expect(201);
      const repeat = await http('post', '/orders', 'a', body).expect(201);
      expect(repeat.body.id).toBe(first.body.id);
      ids.order = first.body.id;

      const parallelKey = `parity-${run}-bbbbbbbbbbbb`;
      const parallelBody = orderBody([{ id: products.silk, quantity: 1 }], {
        idempotencyKey: parallelKey,
      });
      const results = await Promise.all(
        [0, 1, 2].map(() => http('post', '/orders', 'a', parallelBody)),
      );
      for (const res of results) expect(res.status).toBe(201);
      expect(new Set(results.map((r) => r.body.id)).size).toBe(1);

      expect(await stockOf(products.silk)).toBe(before - 3);
      expect(
        await prisma.order.count({
          where: { userId: ids.a, idempotencyKey: { in: [key, parallelKey] } },
        }),
      ).toBe(2);
      expect(
        await prisma.stockMovement.count({
          where: { orderId: first.body.id, type: 'ORDER_PLACED' },
        }),
      ).toBe(1);
    });

    it('uses database prices and refuses client totals or unknown fields', async () => {
      await http(
        'post',
        '/orders',
        'a',
        orderBody([{ id: products.cotton, quantity: 1, price: 1 }]),
      ).expect(400);
      await http(
        'post',
        '/orders',
        'a',
        orderBody([{ id: products.cotton, quantity: 1 }], { totalAmount: 1 }),
      ).expect(400);
      await http(
        'post',
        '/orders',
        'a',
        orderBody([{ id: products.cotton, quantity: 1 }], {
          idempotencyKey: 'short',
        }),
      ).expect(400);

      const res = await http(
        'post',
        '/orders',
        'a',
        orderBody([{ id: products.cotton, quantity: 2 }]),
      ).expect(201);
      expect(Number(res.body.totalAmount)).toBe(1800);
      expect(res.body.payment).toMatchObject({
        method: 'COD',
        status: 'PENDING',
      });
    });

    it('e-mails the customer when the order is placed', () => {
      const placed = mail.outbox.filter(
        (m) => m.to === customerDetails.email && /received/.test(m.subject),
      );
      expect(placed.length).toBeGreaterThanOrEqual(2);
      expect(placed[0].text).toMatch(/Cash on Delivery/);
    });

    it("never lets a customer cancel another customer's order", async () => {
      await http('patch', `/orders/my-orders/${ids.order}/cancel`, 'b').expect(
        404,
      );
      const mine = await http('get', '/orders/my-orders', 'b').expect(200);
      expect(mine.body.map((o: Json) => o.id)).not.toContain(ids.order);
    });

    it('audits staff status changes, validates transitions and notifies the customer', async () => {
      await http('patch', `/orders/${ids.order}/status`, 'a', {
        status: 'CONFIRMED',
      }).expect(403);
      await http('patch', `/orders/${ids.order}/status`, 'om', {
        status: 'DELIVERED',
      }).expect(400);
      await http('patch', `/orders/${ids.order}/status`, 'om', {
        status: 'CONFIRMED',
      }).expect(200);

      const audit = await prisma.adminActivityLog.findFirst({
        where: {
          action: 'ORDER_STATUS_UPDATED',
          targetId: String(ids.order),
        },
      });
      expect(audit).toMatchObject({ actorId: ids.om });
      expect(audit?.details).toMatchObject({
        from: 'PENDING',
        to: 'CONFIRMED',
      });
      expect(
        mail.outbox.some(
          (m) =>
            m.to === customerDetails.email && /has been confirmed/.test(m.text),
        ),
      ).toBe(true);
    });

    it('restores stock once when the customer cancels', async () => {
      const before = await stockOf(products.silk);
      await http('patch', `/orders/my-orders/${ids.order}/cancel`, 'a').expect(
        200,
      );
      await http('patch', `/orders/my-orders/${ids.order}/cancel`, 'a').expect(
        400,
      );
      expect(await stockOf(products.silk)).toBe(before + 2);
      expect(
        await prisma.stockMovement.count({
          where: { orderId: ids.order, type: 'ORDER_CANCELLED' },
        }),
      ).toBe(1);
    });
  });

  // ------------------------------------------------------------------
  describe('hidden categories stay off the storefront', () => {
    const KIDS = 'Kids Wear';
    let kidsCategoryId: number;
    let kidsName: string;

    const setKidsVisible = (isActive: boolean) =>
      http('patch', `/admin/categories/${kidsCategoryId}`, 'super', {
        isActive,
      }).expect(200);

    beforeAll(async () => {
      kidsCategoryId = (
        await prisma.category.findUniqueOrThrow({ where: { name: KIDS } })
      ).id;
      kidsName = `Parity Kids Frock ${run}`;
      await createProduct('kids', {
        name: kidsName,
        category: KIDS,
        subCategory: 'Dresses',
        price: 700,
        stock: 3,
      });
      // Customer A saves it while the category is still visible.
      await http('post', '/wishlist', 'a', {
        productId: products.kids,
      }).expect(200);
      await setKidsVisible(false);
    });

    afterAll(async () => {
      // Always show the category again, even if a test failed.
      await prisma.category.update({
        where: { id: kidsCategoryId },
        data: { isActive: true },
      });
    });

    it('hides the products from listings, search, filters and details', async () => {
      const listed = await http('get', '/products').expect(200);
      expect(listed.body.map((p: Json) => p.id)).not.toContain(products.kids);

      const searched = await http(
        'get',
        `/products?search=${encodeURIComponent(kidsName)}&page=1&limit=24`,
      ).expect(200);
      expect(searched.body).toMatchObject({ items: [], total: 0 });

      const filtered = await http(
        'get',
        `/products?category=${encodeURIComponent(KIDS)}&page=1&limit=100`,
      ).expect(200);
      expect(filtered.body.items.map((p: Json) => p.category)).not.toContain(
        KIDS,
      );

      await http('get', `/products/${products.kids}`).expect(404);

      const categories = await http('get', '/categories').expect(200);
      expect(categories.body.map((c: Json) => c.name)).not.toContain(KIDS);

      // Other categories are unaffected.
      await http('get', `/products/${products.cotton}`).expect(200);
    });

    it('still lets authorised staff find and edit them', async () => {
      const admin = await http(
        'get',
        `/products/admin?search=${encodeURIComponent(kidsName)}&page=1&limit=24`,
        'super',
      ).expect(200);
      expect(admin.body.items.map((p: Json) => p.id)).toEqual([products.kids]);

      await http('patch', `/products/${products.kids}`, 'super', {
        name: kidsName,
        description: `Edited while hidden ${run}`,
        category: KIDS,
        subCategory: 'Dresses',
        price: 700,
      }).expect(200);
    });

    it('marks saved items unavailable and refuses new wishlist adds', async () => {
      const list = await http('get', '/wishlist', 'a').expect(200);
      const saved = list.body.items.find(
        (i: Json) => i.productId === products.kids,
      );
      expect(saved).toMatchObject({ available: false });

      await http('post', '/wishlist', 'b', {
        productId: products.kids,
      }).expect(404);
      const merged = await http('post', '/wishlist/merge', 'b', {
        productIds: [products.kids],
      }).expect(200);
      expect(merged.body.items.map((i: Json) => i.productId)).not.toContain(
        products.kids,
      );
    });

    it('cannot be quoted or ordered, and stock is untouched', async () => {
      const quote = await http('post', '/orders/quote', undefined, {
        items: [{ id: products.kids, quantity: 1 }],
      }).expect(200);
      expect(JSON.stringify(quote.body)).toContain(
        'This product is no longer available.',
      );

      const order = await http(
        'post',
        '/orders',
        'b',
        orderBody([{ id: products.kids, quantity: 1 }]),
      ).expect(400);
      expect(JSON.stringify(order.body)).toMatch(/unavailable/);
      expect(await stockOf(products.kids)).toBe(3);
    });

    it('shows the products again once the category is visible', async () => {
      await setKidsVisible(true);
      await http('get', `/products/${products.kids}`).expect(200);
      const searched = await http(
        'get',
        `/products?search=${encodeURIComponent(kidsName)}&page=1&limit=24`,
      ).expect(200);
      expect(searched.body.total).toBe(1);
      const list = await http('get', '/wishlist', 'a').expect(200);
      expect(
        list.body.items.find((i: Json) => i.productId === products.kids),
      ).toMatchObject({ available: true });
    });
  });

  // ------------------------------------------------------------------
  describe('password reset and password change', () => {
    it('answers the same for unknown e-mails and sends a one-time link', async () => {
      const unknown = await http('post', '/auth/forgot-password', undefined, {
        email: `nobody-${run}@maad-test.invalid`,
      }).expect(201);
      const known = await http('post', '/auth/forgot-password', undefined, {
        email: customerDetails.email.toUpperCase(),
      }).expect(201);
      expect(known.body).toEqual(unknown.body);
      expect(JSON.stringify(known.body)).not.toMatch(/token/i);

      const user = await prisma.user.findUniqueOrThrow({
        where: { id: ids.a },
      });
      // Stored in its own column, as a hash; the setup column is untouched.
      expect(user.passwordResetTokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(user.resetPasswordToken).toBeNull();

      // send() runs in the background; wait for it.
      await new Promise((resolve) => setTimeout(resolve, 50));
      const message = [...mail.outbox]
        .reverse()
        .find((m) => m.to === customerDetails.email && /Reset/.test(m.subject));
      const token = /#token=([a-f0-9]{64})/.exec(message?.text ?? '')?.[1];
      expect(token).toBeDefined();
      expect(user.passwordResetTokenHash).not.toBe(token);
      tokens.reset = token as string;
    });

    it('resets once, ends old sessions and signs in with the new password', async () => {
      await http('post', '/auth/reset-password', undefined, {
        token: 'f'.repeat(64),
        newPassword: 'Reset1Password',
      }).expect(400);
      await http('post', '/auth/reset-password', undefined, {
        token: tokens.reset,
        newPassword: 'weak',
      }).expect(400);

      await http('post', '/auth/reset-password', undefined, {
        token: tokens.reset,
        newPassword: 'Reset1Password',
      }).expect(201);
      await http('post', '/auth/reset-password', undefined, {
        token: tokens.reset,
        newPassword: 'Another1Password',
      }).expect(400);

      // The token issued before the reset no longer works.
      await http('get', '/wishlist', 'a').expect(401);

      await http('post', '/auth/login', undefined, {
        email: customerDetails.email,
        password: PASSWORD,
      }).expect(401);
      const login = await http('post', '/auth/login', undefined, {
        email: customerDetails.email,
        password: 'Reset1Password',
      }).expect(201);
      tokens.a = login.body.accessToken;
      await http('get', '/wishlist', 'a').expect(200);
    });

    it('changing the password ends other sessions but keeps this one', async () => {
      const oldToken = tokens.a;
      const res = await http('post', '/auth/change-password', 'a', {
        currentPassword: 'Reset1Password',
        newPassword: 'Changed1Password',
      }).expect(201);
      expect(typeof res.body.accessToken).toBe('string');

      await request(server)
        .get('/wishlist')
        .set({ Authorization: `Bearer ${oldToken}` })
        .expect(401);
      await request(server)
        .get('/wishlist')
        .set({ Authorization: `Bearer ${res.body.accessToken}` })
        .expect(200);
    });

    it('cancels a pending reset link when the password is changed', async () => {
      await http('post', '/auth/forgot-password', undefined, {
        email: customerDetails.email,
      }).expect(201);
      await new Promise((resolve) => setTimeout(resolve, 50));
      const message = [...mail.outbox]
        .reverse()
        .find((m) => m.to === customerDetails.email && /Reset/.test(m.subject));
      const pending = /#token=([a-f0-9]{64})/.exec(message?.text ?? '')?.[1];
      expect(pending).toBeDefined();

      const login = await http('post', '/auth/login', undefined, {
        email: customerDetails.email,
        password: 'Changed1Password',
      }).expect(201);
      await request(server)
        .post('/auth/change-password')
        .set({ Authorization: `Bearer ${login.body.accessToken}` })
        .send({
          currentPassword: 'Changed1Password',
          newPassword: 'Final1Password',
        })
        .expect(201);

      await http('post', '/auth/reset-password', undefined, {
        token: pending,
        newPassword: 'Hijack1Password',
      }).expect(400);
      await http('post', '/auth/login', undefined, {
        email: customerDetails.email,
        password: 'Final1Password',
      }).expect(201);
    });

    it('refuses an expired reset link', async () => {
      const email = `parity-b-${run}@maad-test.invalid`;
      await http('post', '/auth/forgot-password', undefined, {
        email,
      }).expect(201);
      await new Promise((resolve) => setTimeout(resolve, 50));
      const message = [...mail.outbox]
        .reverse()
        .find((m) => m.to === email && /Reset/.test(m.subject));
      const token = /#token=([a-f0-9]{64})/.exec(message?.text ?? '')?.[1];
      expect(token).toBeDefined();
      await prisma.user.update({
        where: { id: ids.b },
        data: { passwordResetExpiresAt: new Date(Date.now() - 1000) },
      });
      await http('post', '/auth/reset-password', undefined, {
        token,
        newPassword: 'Expired1Password',
      }).expect(400);
      await http('post', '/auth/login', undefined, {
        email,
        password: PASSWORD,
      }).expect(201);
    });

    it('keeps reset links and staff invitations apart', async () => {
      const email = `parity-invitee-${run}@maad-test.invalid`;
      const invite = await http('post', '/admin/team/invite', 'super', {
        name: 'Parity Invitee',
        email,
        role: 'PRODUCT_MANAGER',
      }).expect(201);
      const invitationToken = /#token=([A-Za-z0-9_-]{43})$/.exec(
        invite.body.setupUrl as string,
      )?.[1] as string;
      expect(invitationToken).toBeDefined();
      // An invitation token is not a setup or reset token.
      await http('post', '/auth/complete-setup', undefined, {
        token: invitationToken,
        password: 'Setup1Password',
      }).expect(400);
      await http('post', '/auth/invitation/accept', undefined, {
        token: invitationToken,
        password: 'Invite1Password',
      }).expect(200);
      const memberId = (
        await prisma.user.findUniqueOrThrow({ where: { email } })
      ).id;

      // The owner issues a one-time setup link for the existing member.
      const reinvite = await http(
        'post',
        `/admin/team/${memberId}/reinvite`,
        'super',
      ).expect(201);
      const setupToken = /#token=([A-Za-z0-9_-]{43})$/.exec(
        reinvite.body.setupUrl as string,
      )?.[1] as string;
      expect(setupToken).toBeDefined();
      const setupHashBefore = (
        await prisma.user.findUniqueOrThrow({ where: { id: memberId } })
      ).resetPasswordToken;
      expect(setupHashBefore).toMatch(/^[a-f0-9]{64}$/);

      // A reset request for the invitee neither replaces the invitation nor
      // changes how the Team page reports it.
      await http('post', '/auth/forgot-password', undefined, {
        email,
      }).expect(201);
      await new Promise((resolve) => setTimeout(resolve, 50));
      const resetMail = [...mail.outbox]
        .reverse()
        .find((m) => m.to === email && /Reset/.test(m.subject));
      const resetToken = /#token=([a-f0-9]{64})/.exec(
        resetMail?.text ?? '',
      )?.[1] as string;
      expect(resetToken).toBeDefined();
      const afterRequest = await prisma.user.findUniqueOrThrow({
        where: { id: memberId },
      });
      expect(afterRequest.resetPasswordToken).toBe(setupHashBefore);
      expect(afterRequest.passwordResetTokenHash).not.toBeNull();

      // Neither link works in the other workflow.
      await http('post', '/auth/complete-setup', undefined, {
        token: resetToken,
        password: 'Setup1Password',
      }).expect(400);
      await http('post', '/auth/reset-password', undefined, {
        token: setupToken,
        newPassword: 'Reset1Password',
      }).expect(400);

      // A customer who requested a reset is not counted as an invitation.
      const team = await http('get', '/admin/team', 'super').expect(200);
      const members = (team.body.items ?? team.body) as Json[];
      expect(members.map((m) => m.email)).not.toContain(customerDetails.email);
      expect(members.find((m) => m.email === email)?.invitationPending).toBe(
        true,
      );
      expect(JSON.stringify(team.body)).not.toMatch(
        /passwordResetTokenHash|resetPasswordToken/,
      );

      // The invitation still works, and finishing it cancels the reset link.
      await http('post', '/auth/complete-setup', undefined, {
        token: setupToken,
        password: 'Setup1Password',
      }).expect(201);
      const done = await prisma.user.findUniqueOrThrow({
        where: { id: memberId },
      });
      expect(done.resetPasswordToken).toBeNull();
      expect(done.passwordResetTokenHash).toBeNull();
      await http('post', '/auth/reset-password', undefined, {
        token: resetToken,
        newPassword: 'Reset1Password',
      }).expect(400);
      await http('post', '/auth/complete-setup', undefined, {
        token: setupToken,
        password: 'Again1Password',
      }).expect(400);
    });
  });
});
