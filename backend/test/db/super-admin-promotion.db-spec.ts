// SUPER ADMIN SETUP INTEGRATION TESTS - run only through
// `npm run local:test:db` (isolated local server, synthetic data only).
//
// Scenario: the store owner first signed up on the shop as a CUSTOMER, then
// needs Super Admin access for that same e-mail. The only supported way is
// the backend bootstrap script, which records a setup request and sends a
// one-time link. The script changes no account; the same account becomes the
// Super Admin only when the link is used AND the owner confirms converting
// the customer account.
//
// The shared maad_local_test database already holds the permanent test Super
// Admin, and the database allows exactly one that can be neither demoted nor
// deleted. A customer can therefore only be converted in a database without
// one: this suite creates a throwaway database on the same isolated local
// server, migrates it, and drops it again afterwards.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Client } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app-setup';
import { ALL_PERMISSIONS } from '../../src/auth/permissions';
import { PrismaService } from '../../src/prisma/prisma.service';

const SHARED_TEST_URL = process.env.DATABASE_URL ?? 'postgres://x/none';
const shared = new URL(SHARED_TEST_URL);
if (
  process.env.RUN_DB_TESTS !== '1' ||
  shared.pathname !== '/maad_local_test' ||
  !['127.0.0.1', 'localhost'].includes(shared.hostname)
) {
  throw new Error(
    'Super Admin promotion tests must run through `npm run local:test:db`.',
  );
}

const run = randomBytes(4).toString('hex');
// Lower-case letters, digits and "_" only, so it needs no quoting rules.
const PROMO_DB = `maad_local_test_promo_${run}`;
const promoUrl = new URL(SHARED_TEST_URL);
promoUrl.pathname = `/${PROMO_DB}`;

const BACKEND = path.join(__dirname, '../..');
const BOOTSTRAP = path.join(BACKEND, 'scripts/bootstrap-super-admin.cjs');
const OWNER_EMAIL = `owner-${run}@maad-test.invalid`;
const OTHER_EMAIL = `other-owner-${run}@maad-test.invalid`;
const NOT_STAFF = 'You do not have permission to access the admin panel';
const pw = () => `Sa${randomBytes(9).toString('base64url')}7q`;

/**
 * Runs the real bootstrap script against the throwaway database only, with
 * every e-mail setting removed: nothing can be sent, the link is printed.
 */
function bootstrap(email: string) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: promoUrl.toString(),
    FRONTEND_URL: 'http://localhost:5173',
    MAIL_PROVIDER: 'disabled',
    // A machine far from UTC: the stored expiry must not depend on it.
    TZ: 'Asia/Kolkata',
  };
  delete env.RESEND_API_KEY;
  delete env.MAIL_FROM;
  return spawnSync(process.execPath, [BOOTSTRAP, '--email', email], {
    env,
    encoding: 'utf8',
  });
}

const printedToken = (stdout: string) =>
  /\/admin\/super-admin-setup#token=([A-Za-z0-9_-]{43})/.exec(stdout)?.[1];

async function onServer(sql: string) {
  const client = new Client({ connectionString: SHARED_TEST_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

describe('Converting an existing customer to Super Admin through the e-mailed link (throwaway local database)', () => {
  let app: INestApplication | undefined;
  let server: App;
  let prisma: PrismaService;
  let databaseCreated = false;

  const ownerPassword = pw();
  let ownerId: number;
  let customerToken: string;
  let tokenVersionBefore: number;
  let addressId: number;
  let wishlistProductId: number;
  let orderId: number;
  let setupToken: string;
  let newPassword: string;
  let superToken: string;

  beforeAll(async () => {
    await onServer(`CREATE DATABASE ${PROMO_DB}`);
    databaseCreated = true;
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      {
        cwd: BACKEND,
        env: { ...process.env, DATABASE_URL: promoUrl.toString() },
        stdio: 'pipe',
      },
    );

    // PrismaService reads DATABASE_URL when it is constructed (below); the
    // shared value is put back in afterAll.
    process.env.DATABASE_URL = promoUrl.toString();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Several sign-ins come from one address; the real limit (5 per
      // minute) would turn later ones into 429s. Rate limiting itself is
      // unchanged outside this test module.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as App;
    prisma = app.get(PrismaService);

    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(0);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = SHARED_TEST_URL;
    if (databaseCreated) {
      await onServer(`DROP DATABASE IF EXISTS ${PROMO_DB} WITH (FORCE)`);
    }
  }, 60_000);

  it('1. refuses the customer at admin login before setup', async () => {
    const registered = await request(server).post('/auth/register').send({
      name: 'Store Owner',
      email: OWNER_EMAIL,
      password: ownerPassword,
    });
    expect(registered.status).toBe(201);

    const login = await request(server)
      .post('/auth/login')
      .send({ email: OWNER_EMAIL, password: ownerPassword });
    expect(login.status).toBe(201);
    const body = login.body as {
      accessToken: string;
      user: { id: number; role: string };
    };
    expect(body.user.role).toBe('CUSTOMER');
    customerToken = body.accessToken;
    ownerId = body.user.id;
    const asCustomer = { Authorization: `Bearer ${customerToken}` };

    // Customer data that must survive the conversion.
    const address = await request(server)
      .post('/account/addresses')
      .set(asCustomer)
      .send({
        label: 'Home',
        fullName: 'Store Owner',
        phone: '9876543210',
        address: '1 Test Street',
        city: 'Hyderabad',
        state: 'Telangana',
        postalCode: '500001',
        isDefault: true,
      });
    expect(address.status).toBe(201);
    addressId = (address.body as { id: number }).id;

    const product = await prisma.product.create({
      data: {
        name: `Promotion test saree ${run}`,
        price: '1499.00',
        category: 'Sarees',
        stock: 5,
      },
    });
    wishlistProductId = product.id;
    const wish = await request(server)
      .post('/wishlist')
      .set(asCustomer)
      .send({ productId: product.id });
    expect(wish.status).toBe(200);

    const order = await prisma.order.create({
      data: {
        orderNumber: `PROMO-${run}`,
        userId: ownerId,
        totalAmount: '1499.00',
        shippingName: 'Store Owner',
        shippingPhone: '9876543210',
        shippingEmail: OWNER_EMAIL,
        address: '1 Test Street',
        city: 'Hyderabad',
        state: 'Telangana',
        postalCode: '500001',
        items: {
          create: [{ productId: product.id, quantity: 1, price: '1499.00' }],
        },
      },
    });
    orderId = order.id;

    // The admin login is refused for the customer role...
    const adminLogin = await request(server)
      .post('/auth/admin-login')
      .send({ email: OWNER_EMAIL, password: ownerPassword });
    expect(adminLogin.status).toBe(401);
    expect((adminLogin.body as { message: string }).message).toBe(NOT_STAFF);
    expect(JSON.stringify(adminLogin.body)).not.toContain('accessToken');

    // ...the refusal is recorded (without a password)...
    const refused = await prisma.loginEvent.findFirstOrThrow({
      where: { email: OWNER_EMAIL, success: false },
      orderBy: { id: 'desc' },
    });
    expect(refused.reason).toBe('not_staff');
    expect(refused.userId).toBe(ownerId);

    // ...and a customer token opens no admin API.
    for (const url of [
      '/admin/reports/overview',
      '/admin/team',
      '/admin/audit-logs',
    ]) {
      const res = await request(server).get(url).set(asCustomer);
      expect([401, 403]).toContain(res.status);
    }

    tokenVersionBefore = (
      await prisma.user.findUniqueOrThrow({ where: { id: ownerId } })
    ).tokenVersion;
  });

  it('2. the bootstrap script records a request but changes no account', async () => {
    const result = bootstrap(OWNER_EMAIL);
    expect(result.status).toBe(0);
    const token = printedToken(result.stdout);
    expect(token).toBeDefined();
    setupToken = token!;
    // The script never prints the database URL or its password.
    expect(result.stdout + result.stderr).not.toContain(promoUrl.host);
    if (promoUrl.password) {
      expect(result.stdout + result.stderr).not.toContain(promoUrl.password);
    }

    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: OWNER_EMAIL },
    });
    expect(owner.role).toBe('CUSTOMER');
    expect(owner.tokenVersion).toBe(tokenVersionBefore);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(0);

    // Only the hash of the token is stored.
    const setup = await prisma.superAdminSetup.findFirstOrThrow({
      where: { email: OWNER_EMAIL, status: 'PENDING' },
    });
    expect(setup.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(setup.tokenHash).not.toContain(setupToken);
    expect(setup.deliveredByEmail).toBe(false);
    // Valid for 30 minutes from now, read back as UTC (not shifted by the
    // script machine's +05:30 time zone).
    const minutesLeft = (setup.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutesLeft).toBeGreaterThan(28);
    expect(minutesLeft).toBeLessThanOrEqual(30.5);
    expect(
      (setup.expiresAt.getTime() - setup.createdAt.getTime()) / 60_000,
    ).toBeCloseTo(30, 0);

    // The customer can still sign in and use the old session.
    const login = await request(server)
      .post('/auth/login')
      .send({ email: OWNER_EMAIL, password: ownerPassword });
    expect(login.status).toBe(201);
    const addresses = await request(server)
      .get('/account/addresses')
      .set({ Authorization: `Bearer ${customerToken}` });
    expect(addresses.status).toBe(200);

    const log = await prisma.adminActivityLog.findFirstOrThrow({
      where: { action: 'SUPER_ADMIN_SETUP_REQUESTED' },
      orderBy: { id: 'desc' },
    });
    expect(log.actorId).toBeNull();
    expect(JSON.stringify(log.details)).not.toContain(setupToken);
  });

  it('3. the link converts the customer account only after explicit confirmation', async () => {
    const preview = await request(server)
      .post('/auth/super-admin-setup/preview')
      .send({ token: setupToken });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({
      email: OWNER_EMAIL,
      existingAccount: true,
      alreadySuperAdmin: false,
    });

    newPassword = pw();
    const unconfirmed = await request(server)
      .post('/auth/super-admin-setup/complete')
      .send({ token: setupToken, password: newPassword });
    expect(unconfirmed.status).toBe(409);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: ownerId } })).role,
    ).toBe('CUSTOMER');

    const confirmed = await request(server)
      .post('/auth/super-admin-setup/complete')
      .send({
        token: setupToken,
        password: newPassword,
        confirmAccountConversion: true,
      });
    expect(confirmed.status).toBe(200);

    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: OWNER_EMAIL },
    });
    expect(owner.id).toBe(ownerId);
    expect(owner.role).toBe('SUPER_ADMIN');
    expect(owner.isActive).toBe(true);
    expect(owner.permissions).toEqual([]);
    expect(owner.tokenVersion).toBeGreaterThan(tokenVersionBefore);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);

    // Same rows, still linked to the same account.
    const addresses = await prisma.customerAddress.findMany({
      where: { userId: ownerId },
    });
    expect(addresses.map((a) => a.id)).toEqual([addressId]);
    const wishlist = await prisma.wishlistItem.findMany({
      where: { userId: ownerId },
    });
    expect(wishlist.map((w) => w.productId)).toEqual([wishlistProductId]);
    const orders = await prisma.order.findMany({
      where: { userId: ownerId },
      include: { items: true },
    });
    expect(orders.map((o) => o.id)).toEqual([orderId]);
    expect(orders[0].items).toHaveLength(1);

    const log = await prisma.adminActivityLog.findFirstOrThrow({
      where: { action: 'SUPER_ADMIN_BOOTSTRAPPED', targetId: String(ownerId) },
    });
    expect(log.actorId).toBe(ownerId);
    expect(log.details).toMatchObject({ convertedCustomerAccount: true });

    // The old password and the old customer session no longer work.
    for (const endpoint of ['/auth/login', '/auth/admin-login']) {
      const res = await request(server)
        .post(endpoint)
        .send({ email: OWNER_EMAIL, password: ownerPassword });
      expect(res.status).toBe(401);
    }
    const asOldCustomer = { Authorization: `Bearer ${customerToken}` };
    for (const url of [
      '/account/addresses',
      '/wishlist',
      '/admin/reports/overview',
    ]) {
      const res = await request(server).get(url).set(asOldCustomer);
      expect(res.status).toBe(401);
    }
  });

  it('4. the link works once, and the new password opens the admin panel', async () => {
    const reuse = await request(server)
      .post('/auth/super-admin-setup/complete')
      .send({
        token: setupToken,
        password: pw(),
        confirmAccountConversion: true,
      });
    expect(reuse.status).toBe(400);

    const login = await request(server)
      .post('/auth/admin-login')
      .send({ email: OWNER_EMAIL, password: newPassword });
    expect(login.status).toBe(201);
    const body = login.body as {
      accessToken: string;
      user: { id: number; role: string; permissions: string[] };
    };
    expect(body.user.id).toBe(ownerId);
    expect(body.user.role).toBe('SUPER_ADMIN');
    expect([...body.user.permissions].sort()).toEqual(
      [...ALL_PERMISSIONS].sort(),
    );
    expect(JSON.stringify(body)).not.toContain('passwordHash');
    superToken = body.accessToken;

    const success = await prisma.loginEvent.findFirstOrThrow({
      where: { email: OWNER_EMAIL, success: true },
      orderBy: { id: 'desc' },
    });
    expect(success.userId).toBe(ownerId);
  });

  it('5. the Super Admin can use the reports, team and audit-log APIs', async () => {
    const asSuper = { Authorization: `Bearer ${superToken}` };
    for (const url of [
      '/admin/reports/overview',
      '/admin/team',
      '/admin/audit-logs',
    ]) {
      const res = await request(server).get(url).set(asSuper);
      expect(res.status).toBe(200);
    }
  });

  it('6. only one Super Admin can exist, even written directly to the database', async () => {
    await expect(
      prisma.user.create({
        data: {
          name: 'x',
          email: `second-super-${run}@maad-test.invalid`,
          passwordHash: 'x',
          role: 'SUPER_ADMIN',
        },
      }),
    ).rejects.toThrow(/Only one Super Admin|Unique constraint failed/);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
  });

  it('7. bootstrap refuses a different e-mail, new or an existing customer', async () => {
    // No account yet for this address: nothing may be created.
    const fresh = bootstrap(`new-${OTHER_EMAIL}`);
    expect(fresh.status).not.toBe(0);
    expect(fresh.stderr).toMatch(
      /different Super Admin account already exists/,
    );
    expect(
      await prisma.user.findUnique({ where: { email: `new-${OTHER_EMAIL}` } }),
    ).toBeNull();

    // An existing customer is left exactly as it was.
    const otherPassword = pw();
    const registered = await request(server).post('/auth/register').send({
      name: 'Other Customer',
      email: OTHER_EMAIL,
      password: otherPassword,
    });
    expect(registered.status).toBe(201);
    const before = await prisma.user.findUniqueOrThrow({
      where: { email: OTHER_EMAIL },
    });

    const existing = bootstrap(OTHER_EMAIL);
    expect(existing.status).not.toBe(0);
    expect(existing.stderr).toMatch(
      /different Super Admin account already exists/,
    );

    const after = await prisma.user.findUniqueOrThrow({
      where: { email: OTHER_EMAIL },
    });
    expect(after.role).toBe('CUSTOMER');
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.tokenVersion).toBe(before.tokenVersion);
    const stillCustomer = await request(server)
      .post('/auth/login')
      .send({ email: OTHER_EMAIL, password: otherPassword });
    expect(stillCustomer.status).toBe(201);

    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
    });
    expect(owner.email).toBe(OWNER_EMAIL);
  });

  it('8. re-running bootstrap for the same e-mail changes nothing until the new link sets a password', async () => {
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
    });
    const again = bootstrap(OWNER_EMAIL);
    expect(again.status).toBe(0);
    const token = printedToken(again.stdout);
    expect(token).toBeDefined();

    const unchanged = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
    });
    expect(unchanged.passwordHash).toBe(before.passwordHash);
    expect(unchanged.tokenVersion).toBe(before.tokenVersion);

    const preview = await request(server)
      .post('/auth/super-admin-setup/preview')
      .send({ token });
    expect(preview.body).toMatchObject({ alreadySuperAdmin: true });

    const password = pw();
    const done = await request(server)
      .post('/auth/super-admin-setup/complete')
      .send({ token, password });
    expect(done.status).toBe(200);
    const after = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
    });
    expect(after.role).toBe('SUPER_ADMIN');
    expect(after.passwordHash).not.toBe(before.passwordHash);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
    const login = await request(server)
      .post('/auth/admin-login')
      .send({ email: OWNER_EMAIL, password });
    expect(login.status).toBe(201);
  });
});
