// SUPER ADMIN ACCOUNT-CLAIM INTEGRATION TESTS - run only through
// `npm run local:test:db` (isolated local server, synthetic data only).
//
// Scenario: the store owner signed up on the shop as a CUSTOMER, and e-mail
// delivery is not available, so the e-mailed setup link cannot be used. The
// backend-only script (--claim-existing-account) opens a short claim for that
// one account; the owner, signed in and re-entering the current password,
// turns the SAME account (same id and data) into the Super Admin. No token or
// link exists at any point, and no e-mail is sent.
//
// Like the e-mailed-link suite, this needs a database without a Super Admin,
// so it creates a throwaway database on the same isolated local server,
// migrates it, and drops it again afterwards.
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
import { PrismaService } from '../../src/prisma/prisma.service';

const SHARED_TEST_URL = process.env.DATABASE_URL ?? 'postgres://x/none';
const shared = new URL(SHARED_TEST_URL);
if (
  process.env.RUN_DB_TESTS !== '1' ||
  shared.pathname !== '/maad_local_test' ||
  !['127.0.0.1', 'localhost'].includes(shared.hostname)
) {
  throw new Error(
    'Super Admin claim tests must run through `npm run local:test:db`.',
  );
}

const run = randomBytes(4).toString('hex');
const CLAIM_DB = `maad_local_test_claim_${run}`;
const claimUrl = new URL(SHARED_TEST_URL);
claimUrl.pathname = `/${CLAIM_DB}`;

const BACKEND = path.join(__dirname, '../..');
const BOOTSTRAP = path.join(BACKEND, 'scripts/bootstrap-super-admin.cjs');
const OWNER_EMAIL = `claim-owner-${run}@maad-test.invalid`;
const OTHER_EMAIL = `claim-other-${run}@maad-test.invalid`;
const pw = () => `Ca${randomBytes(9).toString('base64url')}7q`;

/** The real script, against the throwaway database, with no e-mail settings. */
function openClaim(email: string) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: claimUrl.toString(),
    MAIL_PROVIDER: 'disabled',
    TZ: 'Asia/Kolkata',
  };
  delete env.RESEND_API_KEY;
  delete env.MAIL_FROM;
  return spawnSync(
    process.execPath,
    [BOOTSTRAP, '--email', email, '--claim-existing-account'],
    { env, encoding: 'utf8' },
  );
}

async function onServer(sql: string) {
  const client = new Client({ connectionString: SHARED_TEST_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

describe('Claiming Super Admin for an existing customer account without e-mail (throwaway local database)', () => {
  let app: INestApplication | undefined;
  let server: App;
  let prisma: PrismaService;
  let databaseCreated = false;

  const ownerPassword = pw();
  const otherPassword = pw();
  let ownerId: number;
  let ownerToken: string;
  let otherToken: string;
  let addressId: number;
  let tokenVersionBefore: number;
  let newPassword: string;

  const asOwner = () => ({ Authorization: `Bearer ${ownerToken}` });
  const claim = (headers: Record<string, string>, body: object) =>
    request(server)
      .post('/auth/super-admin-setup/claim')
      .set(headers)
      .send(body);

  beforeAll(async () => {
    await onServer(`CREATE DATABASE ${CLAIM_DB}`);
    databaseCreated = true;
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      {
        cwd: BACKEND,
        env: { ...process.env, DATABASE_URL: claimUrl.toString() },
        stdio: 'pipe',
      },
    );

    process.env.DATABASE_URL = claimUrl.toString();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Several sign-ins from one address; rate limiting itself is unchanged
      // outside this test module.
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
      await onServer(`DROP DATABASE IF EXISTS ${CLAIM_DB} WITH (FORCE)`);
    }
  }, 60_000);

  it('1. a customer has no claim, and the claim routes need a sign-in', async () => {
    for (const [email, password] of [
      [OWNER_EMAIL, ownerPassword],
      [OTHER_EMAIL, otherPassword],
    ]) {
      const registered = await request(server)
        .post('/auth/register')
        .send({ name: 'Claim Test', email, password });
      expect(registered.status).toBe(201);
    }
    const login = await request(server)
      .post('/auth/login')
      .send({ email: OWNER_EMAIL, password: ownerPassword });
    expect(login.status).toBe(201);
    const body = login.body as { accessToken: string; user: { id: number } };
    ownerToken = body.accessToken;
    ownerId = body.user.id;
    const other = await request(server)
      .post('/auth/login')
      .send({ email: OTHER_EMAIL, password: otherPassword });
    otherToken = (other.body as { accessToken: string }).accessToken;

    const address = await request(server)
      .post('/account/addresses')
      .set(asOwner())
      .send({
        label: 'Home',
        fullName: 'Store Owner',
        phone: '9876543210',
        address: '1 Claim Street',
        city: 'Hyderabad',
        state: 'Telangana',
        postalCode: '500001',
        isDefault: true,
      });
    expect(address.status).toBe(201);
    addressId = (address.body as { id: number }).id;

    // Without a sign-in: 401, never a claim.
    expect(
      (await request(server).get('/auth/super-admin-setup/claim')).status,
    ).toBe(401);
    expect(
      (
        await claim(
          {},
          {
            currentPassword: ownerPassword,
            newPassword: pw(),
            confirmAccountConversion: true,
          },
        )
      ).status,
    ).toBe(401);

    // Signed in, but nothing open yet.
    const status = await request(server)
      .get('/auth/super-admin-setup/claim')
      .set(asOwner());
    expect(status.status).toBe(200);
    expect(status.body).toEqual({ open: false });
    const early = await claim(asOwner(), {
      currentPassword: ownerPassword,
      newPassword: pw(),
      confirmAccountConversion: true,
    });
    expect(early.status).toBe(400);

    tokenVersionBefore = (
      await prisma.user.findUniqueOrThrow({ where: { id: ownerId } })
    ).tokenVersion;
  });

  it('2. the script refuses a missing account and opens a token-free claim for the customer', async () => {
    const missing = openClaim(`nobody-${run}@maad-test.invalid`);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(/No account uses this e-mail/);
    expect(await prisma.superAdminSetup.count()).toBe(0);

    const opened = openClaim(OWNER_EMAIL);
    expect(opened.status).toBe(0);
    expect(opened.stdout).toMatch(/Super Admin claim opened/);
    expect(opened.stdout).toMatch(/\/account\/super-admin-claim/);
    // No link, no token, no database details.
    const output = opened.stdout + opened.stderr;
    expect(output).not.toMatch(/#token=|super-admin-setup#/);
    expect(output).not.toContain(claimUrl.host);
    if (claimUrl.password) {
      expect(output).not.toContain(claimUrl.password);
    }

    const row = await prisma.superAdminSetup.findFirstOrThrow({
      where: { status: 'PENDING' },
    });
    expect(row).toMatchObject({
      method: 'ACCOUNT_CLAIM',
      email: OWNER_EMAIL,
      targetUserId: ownerId,
      tokenHash: null,
      deliveredByEmail: false,
    });
    // 15 minutes, stored as UTC whatever the script machine's time zone.
    const minutesLeft = (row.expiresAt.getTime() - Date.now()) / 60_000;
    expect(minutesLeft).toBeGreaterThan(13);
    expect(minutesLeft).toBeLessThanOrEqual(15.5);

    // The account is untouched.
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
    });
    expect(owner.role).toBe('CUSTOMER');
    expect(owner.tokenVersion).toBe(tokenVersionBefore);

    const log = await prisma.adminActivityLog.findFirstOrThrow({
      where: { action: 'SUPER_ADMIN_SETUP_REQUESTED' },
      orderBy: { id: 'desc' },
    });
    expect(log.details).toMatchObject({
      delivery: 'account-claim',
      targetUserId: ownerId,
    });

    const status = await request(server)
      .get('/auth/super-admin-setup/claim')
      .set(asOwner());
    expect(status.body).toMatchObject({ open: true, email: OWNER_EMAIL });
  });

  it('3. another customer cannot see or use the claim', async () => {
    const asOther = { Authorization: `Bearer ${otherToken}` };
    const status = await request(server)
      .get('/auth/super-admin-setup/claim')
      .set(asOther);
    expect(status.body).toEqual({ open: false });
    const attempt = await claim(asOther, {
      currentPassword: otherPassword,
      newPassword: pw(),
      confirmAccountConversion: true,
    });
    expect(attempt.status).toBe(400);
    expect(
      await prisma.superAdminSetup.count({ where: { status: 'PENDING' } }),
    ).toBe(1);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(0);
  });

  it('4. needs the confirmation and a strong new password', async () => {
    const noConfirm = await claim(asOwner(), {
      currentPassword: ownerPassword,
      newPassword: pw(),
      confirmAccountConversion: false,
    });
    expect(noConfirm.status).toBe(400);
    const weak = await claim(asOwner(), {
      currentPassword: ownerPassword,
      newPassword: 'short',
      confirmAccountConversion: true,
    });
    expect(weak.status).toBe(400);
    expect(
      await prisma.superAdminSetup.count({ where: { status: 'PENDING' } }),
    ).toBe(1);
  });

  it('5. one wrong current password cancels the claim; the account and session stay', async () => {
    const wrong = await claim(asOwner(), {
      currentPassword: `${ownerPassword}x`,
      newPassword: pw(),
      confirmAccountConversion: true,
    });
    expect(wrong.status).toBe(403);
    expect(
      await prisma.superAdminSetup.count({ where: { status: 'PENDING' } }),
    ).toBe(0);
    const log = await prisma.adminActivityLog.findFirstOrThrow({
      where: { action: 'SUPER_ADMIN_CLAIM_CANCELLED' },
    });
    expect(log.actorId).toBe(ownerId);
    expect(JSON.stringify(log.details)).not.toContain(ownerPassword);

    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
    });
    expect(owner.role).toBe('CUSTOMER');
    expect(owner.tokenVersion).toBe(tokenVersionBefore);
    // 403, not 401: the customer is still signed in.
    const addresses = await request(server)
      .get('/account/addresses')
      .set(asOwner());
    expect(addresses.status).toBe(200);

    // Even the right password no longer works: the claim is gone.
    const late = await claim(asOwner(), {
      currentPassword: ownerPassword,
      newPassword: pw(),
      confirmAccountConversion: true,
    });
    expect(late.status).toBe(400);
  });

  it('6. an expired claim cannot be used', async () => {
    expect(openClaim(OWNER_EMAIL).status).toBe(0);
    await prisma.superAdminSetup.updateMany({
      where: { status: 'PENDING' },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expired = await claim(asOwner(), {
      currentPassword: ownerPassword,
      newPassword: pw(),
      confirmAccountConversion: true,
    });
    expect(expired.status).toBe(400);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(0);
  });

  it('7. the right password converts the SAME account once, even with two requests at the same time', async () => {
    expect(openClaim(OWNER_EMAIL).status).toBe(0);
    newPassword = pw();
    const body = {
      currentPassword: ownerPassword,
      newPassword,
      confirmAccountConversion: true,
    };
    const results = await Promise.all([
      claim(asOwner(), body),
      claim(asOwner(), body),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses[0]).toBe(200);
    // The other one finds the claim used, or its session already ended.
    expect([400, 401]).toContain(statuses[1]);

    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
    });
    expect(owner.id).toBe(ownerId);
    expect(owner.email).toBe(OWNER_EMAIL);
    expect(owner.role).toBe('SUPER_ADMIN');
    expect(owner.tokenVersion).toBe(tokenVersionBefore + 1);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
    expect(await prisma.user.count({ where: { email: OWNER_EMAIL } })).toBe(1);
    // Customer data stays on the same account.
    expect(
      await prisma.customerAddress.findUniqueOrThrow({
        where: { id: addressId },
      }),
    ).toMatchObject({ userId: ownerId });

    const done = await prisma.superAdminSetup.findFirstOrThrow({
      where: { status: 'COMPLETED' },
    });
    expect(done).toMatchObject({
      method: 'ACCOUNT_CLAIM',
      completedUserId: ownerId,
    });
    const audit = await prisma.adminActivityLog.findFirstOrThrow({
      where: { action: 'SUPER_ADMIN_BOOTSTRAPPED' },
    });
    expect(audit).toMatchObject({
      actorId: ownerId,
      targetId: String(ownerId),
    });
    expect(audit.details).toMatchObject({ via: 'super-admin-account-claim' });
    expect(JSON.stringify(audit.details)).not.toContain(newPassword);
  });

  it('8. old sessions and the old password stop working; the new password opens the admin panel', async () => {
    const oldSession = await request(server)
      .get('/account/addresses')
      .set(asOwner());
    expect(oldSession.status).toBe(401);

    const oldPassword = await request(server)
      .post('/auth/admin-login')
      .send({ email: OWNER_EMAIL, password: ownerPassword });
    expect(oldPassword.status).toBe(401);

    const login = await request(server)
      .post('/auth/admin-login')
      .send({ email: OWNER_EMAIL, password: newPassword });
    expect(login.status).toBe(201);
    const superToken = (login.body as { accessToken: string }).accessToken;
    for (const url of [
      '/admin/reports/overview',
      '/admin/team',
      '/admin/audit-logs',
    ]) {
      const res = await request(server)
        .get(url)
        .set({ Authorization: `Bearer ${superToken}` });
      expect(res.status).toBe(200);
    }
  });

  it('9. no further claim can be opened once a Super Admin exists', async () => {
    for (const email of [OWNER_EMAIL, OTHER_EMAIL]) {
      const again = openClaim(email);
      expect(again.status).toBe(1);
      expect(again.stderr).toMatch(/A Super Admin account already exists/);
    }
    expect(
      await prisma.superAdminSetup.count({ where: { status: 'PENDING' } }),
    ).toBe(0);
  });

  it('10. the database keeps each request kind to its own fields', async () => {
    const hash = 'a'.repeat(64);
    await expect(
      prisma.$executeRaw`INSERT INTO "SuperAdminSetup" (email, method, "targetUserId", "tokenHash", "expiresAt")
        VALUES (${OTHER_EMAIL}, 'ACCOUNT_CLAIM', ${ownerId}, ${hash}, NOW())`,
    ).rejects.toThrow(/SuperAdminSetup_method_fields/);
    await expect(
      prisma.$executeRaw`INSERT INTO "SuperAdminSetup" (email, method, "expiresAt")
        VALUES (${OTHER_EMAIL}, 'EMAIL_LINK', NOW())`,
    ).rejects.toThrow(/SuperAdminSetup_method_fields/);
    await expect(
      prisma.$executeRaw`INSERT INTO "SuperAdminSetup" (email, method, "targetUserId", "deliveredByEmail", "expiresAt")
        VALUES (${OTHER_EMAIL}, 'ACCOUNT_CLAIM', ${ownerId}, true, NOW())`,
    ).rejects.toThrow(/SuperAdminSetup_method_fields/);
  });
});
