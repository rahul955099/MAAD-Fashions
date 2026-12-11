// ADMIN INVITATION INTEGRATION TESTS - run only through `npm run local:test:db`
// (isolated maad_local_test database). The real MailService is replaced by an
// in-memory fake: no e-mail can ever leave this process. The fake can act as
// "e-mail not configured", "Resend delivered" or "Resend failed", and keeps
// every message in an outbox the tests read the link from.
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app-setup';
import {
  MailService,
  type MailMessage,
  type MailProviderName,
} from '../../src/mail/mail.service';
import { PrismaService } from '../../src/prisma/prisma.service';

if (
  process.env.RUN_DB_TESTS !== '1' ||
  new URL(process.env.DATABASE_URL ?? 'postgres://x/none').pathname !==
    '/maad_local_test'
) {
  throw new Error('Invitation tests must run through `npm run local:test:db`.');
}

const run = randomBytes(4).toString('hex');
const SUPER_EMAIL = 'super-admin@maad-test.invalid';
const pw = () => `Iv${randomBytes(9).toString('base64url')}7Q`;
const mail = (who: string) => `${who}-${run}@maad-test.invalid`;

type InviteResponse = {
  invitation: {
    id: number;
    status: string;
    role: string;
    email: string;
    deliveredByEmail: boolean;
  };
  emailSent: boolean;
  setupUrl?: string;
  requiresEmailDelivery?: boolean;
  expiresAt: string;
};

/** In-memory stand-in for MailService: never sends anything. */
class FakeMail {
  provider: MailProviderName = 'disabled';
  deliver = true;
  readonly outbox: MailMessage[] = [];

  use(provider: MailProviderName, deliver = true) {
    this.provider = provider;
    this.deliver = deliver;
  }

  isConfigured() {
    return this.provider !== 'disabled';
  }

  send(message: MailMessage) {
    this.outbox.push(message);
    return Promise.resolve(this.provider !== 'disabled' && this.deliver);
  }

  /** The invitation link in the latest message to `to`. */
  lastLinkTo(to: string) {
    const message = [...this.outbox].reverse().find((m) => m.to === to);
    return /http\S+#token=[A-Za-z0-9_-]{43}/.exec(message?.text ?? '')?.[0];
  }
}

describe('Admin invitations (maad_local_test)', () => {
  let app: INestApplication;
  let server: App;
  let prisma: PrismaService;
  const tokens: Record<string, string> = {};
  const rawTokens: string[] = [];
  const passwords: Record<string, string> = {};
  const fakeMail = new FakeMail();

  const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
  const tokenFrom = (url: string) => {
    const token = new URL(url).hash.replace('#token=', '');
    rawTokens.push(token);
    return token;
  };

  async function invite(body: Record<string, unknown>) {
    return request(server)
      .post('/admin/team/invite')
      .set(auth('super'))
      .send(body);
  }

  async function adminLogin(email: string, password: string) {
    return request(server).post('/auth/admin-login').send({ email, password });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      // Many requests come from one address; the per-route rate limit is
      // covered by the security HTTP tests.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(MailService)
      .useValue(fakeMail)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as App;
    prisma = app.get(PrismaService);

    // Safety: the app must use the in-memory fake, never a real provider.
    expect(app.get(MailService)).toBe(fakeMail);

    const output = execFileSync(
      process.execPath,
      [
        path.join(__dirname, '../../scripts/bootstrap-super-admin.cjs'),
        '--email',
        SUPER_EMAIL,
      ],
      { env: process.env, encoding: 'utf8' },
    );
    const link = /http\S+#token=[A-Za-z0-9_-]{43}/.exec(output)?.[0];
    passwords.super = pw();
    const setup = await request(server)
      .post('/auth/complete-setup')
      .send({ token: new URL(link!).hash.slice(7), password: passwords.super });
    expect(setup.status).toBe(201);
    const login = await adminLogin(SUPER_EMAIL, passwords.super);
    tokens.super = (login.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  // -------------------------------------------------------------------
  // Security fix: an invitation never upgrades an account by itself, and an
  // existing account is only upgraded through a link delivered by e-mail.
  // -------------------------------------------------------------------

  let customerInviteId = 0;
  let failedToken = '';
  let emailedToken = '';
  let customerBefore: {
    passwordHash: string | null;
    tokenVersion: number;
  } = { passwordHash: null, tokenVersion: 0 };

  beforeEach(() => fakeMail.use('disabled'));

  const allowResend = (id: number) =>
    prisma.adminInvitation.update({
      where: { id },
      data: { lastSentAt: new Date(Date.now() - 120_000) },
    });

  async function expectCustomerUnchanged() {
    const now = await prisma.user.findUniqueOrThrow({
      where: { email: mail('cust') },
    });
    expect(now.role).toBe('CUSTOMER');
    expect(now.permissions).toEqual([]);
    expect(now.passwordHash).toBe(customerBefore.passwordHash);
    expect(now.tokenVersion).toBe(customerBefore.tokenVersion);
    expect(
      (await request(server).get('/auth/me').set(auth('customer'))).status,
    ).toBe(200);
  }

  it('1. inviting an existing customer without e-mail gives no copy link and changes nothing', async () => {
    passwords.customer = pw();
    const register = await request(server)
      .post('/auth/register')
      .send({
        name: 'Cust',
        email: mail('cust'),
        password: passwords.customer,
      });
    expect(register.status).toBe(201);
    const customerLogin = await request(server)
      .post('/auth/login')
      .send({ email: mail('cust'), password: passwords.customer });
    tokens.customer = (
      customerLogin.body as { accessToken: string }
    ).accessToken;
    customerBefore = await prisma.user.findUniqueOrThrow({
      where: { email: mail('cust') },
    });

    const response = await invite({
      name: 'Cust Manager',
      email: mail('cust').toUpperCase(),
      role: 'PRODUCT_MANAGER',
    });
    expect(response.status).toBe(201);
    const body = response.body as InviteResponse;
    expect(body.invitation.status).toBe('PENDING');
    expect(body.invitation.email).toBe(mail('cust'));
    expect(body.invitation.deliveredByEmail).toBe(false);
    expect(body.emailSent).toBe(false);
    // An existing account can never be completed through a copy link.
    expect(body.requiresEmailDelivery).toBe(true);
    expect(body).not.toHaveProperty('setupUrl');
    expect(JSON.stringify(body)).not.toMatch(/tokenHash|#token=/);
    expect(fakeMail.outbox).toHaveLength(0);
    customerInviteId = body.invitation.id;

    await expectCustomerUnchanged();
    // The customer password does not open the admin panel ...
    expect((await adminLogin(mail('cust'), passwords.customer)).status).toBe(
      401,
    );
    // ... and the customer session has no staff access.
    expect(
      (await request(server).get('/products/admin').set(auth('customer')))
        .status,
    ).toBe(403);
  });

  it('2. only one pending invitation per email', async () => {
    const duplicate = await invite({
      name: 'Again',
      email: mail('cust'),
      role: 'ORDER_MANAGER',
    });
    expect(duplicate.status).toBe(409);
  });

  it('3. a failed e-mail send gives no link, and even the undelivered token cannot upgrade the customer', async () => {
    const tooSoon = await request(server)
      .post(`/admin/team/invitations/${customerInviteId}/resend`)
      .set(auth('super'));
    expect(tooSoon.status).toBe(429);
    await allowResend(customerInviteId);

    fakeMail.use('resend', false); // Resend configured, but the send fails.
    const resend = await request(server)
      .post(`/admin/team/invitations/${customerInviteId}/resend`)
      .set(auth('super'));
    expect(resend.status).toBe(201);
    const body = resend.body as InviteResponse;
    expect(body.emailSent).toBe(false);
    expect(body.requiresEmailDelivery).toBe(true);
    expect(body).not.toHaveProperty('setupUrl');
    expect(body.invitation.deliveredByEmail).toBe(false);

    // Suppose the undelivered link leaked anyway (here: from the fake outbox).
    failedToken = tokenFrom(fakeMail.lastLinkTo(mail('cust'))!);
    const preview = await request(server)
      .post('/auth/invitation/preview')
      .send({ token: failedToken });
    expect(preview.status).toBe(403);
    expect((preview.body as { message: string }).message).toMatch(
      /must be delivered by email/,
    );
    const accept = await request(server)
      .post('/auth/invitation/accept')
      .send({ token: failedToken, password: pw() });
    expect(accept.status).toBe(403);

    await expectCustomerUnchanged();
    const invitation = await prisma.adminInvitation.findUniqueOrThrow({
      where: { id: customerInviteId },
    });
    expect(invitation.status).toBe('PENDING');
    expect(invitation.deliveredByEmail).toBe(false);
  });

  it('4. a delivered e-mail records delivery; the previous link stops working', async () => {
    await allowResend(customerInviteId);
    fakeMail.use('resend', true);
    const resend = await request(server)
      .post(`/admin/team/invitations/${customerInviteId}/resend`)
      .set(auth('super'));
    expect(resend.status).toBe(201);
    const body = resend.body as InviteResponse & {
      invitation: { sendCount: number };
    };
    expect(body.emailSent).toBe(true);
    expect(body).not.toHaveProperty('setupUrl');
    expect(body.invitation.sendCount).toBe(3);
    expect(body.invitation.deliveredByEmail).toBe(true);
    const stored = await prisma.adminInvitation.findUniqueOrThrow({
      where: { id: customerInviteId },
    });
    expect(stored.deliveredByEmail).toBe(true);

    emailedToken = tokenFrom(fakeMail.lastLinkTo(mail('cust'))!);
    expect(emailedToken).not.toBe(failedToken);
    expect(
      (
        await request(server)
          .post('/auth/invitation/accept')
          .send({ token: failedToken, password: pw() })
      ).status,
    ).toBe(400);

    // Preview shows the invited email and role, never secrets.
    const preview = await request(server)
      .post('/auth/invitation/preview')
      .send({ token: emailedToken });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({
      email: mail('cust'),
      role: 'PRODUCT_MANAGER',
      existingAccount: true,
    });
    expect(JSON.stringify(preview.body)).not.toMatch(/tokenHash|passwordHash/);
    const invalid = await request(server)
      .post('/auth/invitation/preview')
      .send({ token: randomBytes(32).toString('base64url') });
    expect(invalid.status).toBe(400);

    // Still nothing changes before acceptance.
    await expectCustomerUnchanged();
  });

  it('5. concurrent acceptance of the e-mailed link upgrades the customer exactly once', async () => {
    passwords.pm = pw();
    const otherPassword = pw();
    const [a, b] = await Promise.all([
      request(server)
        .post('/auth/invitation/accept')
        .send({ token: emailedToken, password: passwords.pm }),
      request(server)
        .post('/auth/invitation/accept')
        .send({ token: emailedToken, password: otherPassword }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(200);
    expect([400, 409]).toContain(statuses[1]);
    if (b.status === 200) passwords.pm = otherPassword;

    expect(await prisma.user.count({ where: { email: mail('cust') } })).toBe(1);
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: mail('cust') },
    });
    expect(user.role).toBe('PRODUCT_MANAGER');
    const invitation = await prisma.adminInvitation.findUniqueOrThrow({
      where: { id: customerInviteId },
    });
    expect(invitation.status).toBe('ACCEPTED');
    expect(invitation.acceptedUserId).toBe(user.id);
    expect(invitation.activeEmail).toBeNull();

    // Old customer session ended (tokenVersion), old password replaced.
    expect(
      (await request(server).get('/auth/me').set(auth('customer'))).status,
    ).toBe(401);
    expect((await adminLogin(mail('cust'), passwords.customer)).status).toBe(
      401,
    );
    const login = await adminLogin(mail('cust'), passwords.pm);
    expect(login.status).toBe(201);
    tokens.pm = (login.body as { accessToken: string }).accessToken;

    // The link is single use.
    expect(
      (
        await request(server)
          .post('/auth/invitation/accept')
          .send({ token: emailedToken, password: pw() })
      ).status,
    ).toBe(400);
  });

  it('5b. a copy link for a new email cannot upgrade a customer account registered later', async () => {
    const response = await invite({
      name: 'Later Customer',
      email: mail('later'),
      role: 'ORDER_MANAGER',
    });
    expect(response.status).toBe(201);
    const body = response.body as InviteResponse;
    // No account yet, e-mail off: the owner gets a copy link.
    expect(body.emailSent).toBe(false);
    expect(body.setupUrl).toMatch(/\/admin\/accept-invitation#token=/);
    const token = tokenFrom(body.setupUrl!);

    // Meanwhile someone registers a customer account with that email.
    const customerPassword = pw();
    passwords.later = customerPassword;
    expect(
      (
        await request(server)
          .post('/auth/register')
          .send({
            name: 'Later',
            email: mail('later'),
            password: customerPassword,
          })
      ).status,
    ).toBe(201);
    const before = await prisma.user.findUniqueOrThrow({
      where: { email: mail('later') },
    });

    const preview = await request(server)
      .post('/auth/invitation/preview')
      .send({ token });
    expect(preview.status).toBe(403);
    const accept = await request(server)
      .post('/auth/invitation/accept')
      .send({ token, password: pw() });
    expect(accept.status).toBe(403);
    expect((accept.body as { message: string }).message).toMatch(
      /must be delivered by email/,
    );
    const after = await prisma.user.findUniqueOrThrow({
      where: { email: mail('later') },
    });
    expect(after.role).toBe('CUSTOMER');
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.tokenVersion).toBe(before.tokenVersion);
    const invitation = await prisma.adminInvitation.findUniqueOrThrow({
      where: { id: body.invitation.id },
    });
    expect(invitation.status).toBe('PENDING');
    expect(invitation.acceptedUserId).toBeNull();
  });

  it('6. a new person gets an account only on acceptance, with the invited permissions', async () => {
    const response = await invite({
      name: 'New Marketer',
      email: mail('mkt'),
      role: 'MARKETING_MANAGER',
      permissions: ['reports.view'],
    });
    expect(response.status).toBe(201);
    expect(await prisma.user.count({ where: { email: mail('mkt') } })).toBe(0);
    // No account yet: nothing to sign in with.
    expect((await adminLogin(mail('mkt'), pw())).status).toBe(401);

    passwords.mkt = pw();
    const accept = await request(server)
      .post('/auth/invitation/accept')
      .send({
        token: tokenFrom((response.body as InviteResponse).setupUrl!),
        password: passwords.mkt,
      });
    expect(accept.status).toBe(200);
    const login = await adminLogin(mail('mkt'), passwords.mkt);
    tokens.mkt = (login.body as { accessToken: string }).accessToken;
    const me = await request(server).get('/auth/me').set(auth('mkt'));
    expect((me.body as { role: string }).role).toBe('MARKETING_MANAGER');
    expect((me.body as { permissions: string[] }).permissions).toEqual(
      expect.arrayContaining(['content.manage', 'reports.view']),
    );
    expect(
      (await request(server).get('/carousel/admin').set(auth('mkt'))).status,
    ).toBe(200);
    expect((await request(server).get('/orders').set(auth('mkt'))).status).toBe(
      403,
    );
  });

  it('7. revoked invitations cannot be accepted', async () => {
    const response = await invite({
      name: 'Revoked',
      email: mail('rev'),
      role: 'ORDER_MANAGER',
    });
    const body = response.body as InviteResponse;
    const token = tokenFrom(body.setupUrl!);

    const revoke = await request(server)
      .post(`/admin/team/invitations/${body.invitation.id}/revoke`)
      .set(auth('super'));
    expect(revoke.status).toBe(201);
    expect((revoke.body as { status: string }).status).toBe('REVOKED');

    const accept = await request(server)
      .post('/auth/invitation/accept')
      .send({ token, password: pw() });
    expect(accept.status).toBe(400);
    expect(await prisma.user.count({ where: { email: mail('rev') } })).toBe(0);

    const again = await request(server)
      .post(`/admin/team/invitations/${body.invitation.id}/revoke`)
      .set(auth('super'));
    expect(again.status).toBe(409);
    const resend = await request(server)
      .post(`/admin/team/invitations/${body.invitation.id}/resend`)
      .set(auth('super'));
    expect(resend.status).toBe(409);
  });

  it('8. expired invitations cannot be used and no longer block a new one', async () => {
    const response = await invite({
      name: 'Late',
      email: mail('late'),
      role: 'CUSTOMER_SUPPORT',
    });
    const body = response.body as InviteResponse;
    const token = tokenFrom(body.setupUrl!);
    await prisma.adminInvitation.update({
      where: { id: body.invitation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    for (const route of ['preview', 'accept']) {
      const result = await request(server)
        .post(`/auth/invitation/${route}`)
        .send({ token, password: pw() });
      expect([route, result.status]).toEqual([route, 400]);
    }
    const list = await request(server)
      .get('/admin/team/invitations')
      .set(auth('super'));
    const listed = (list.body as { id: number; status: string }[]).find(
      (entry) => entry.id === body.invitation.id,
    );
    expect(listed?.status).toBe('EXPIRED');

    const fresh = await invite({
      name: 'Late',
      email: mail('late'),
      role: 'CUSTOMER_SUPPORT',
    });
    expect(fresh.status).toBe(201);
    const old = await prisma.adminInvitation.findUniqueOrThrow({
      where: { id: body.invitation.id },
    });
    expect(old.status).toBe('EXPIRED');
  });

  it('9. SUPER_ADMIN and restricted permissions can never be invited', async () => {
    expect(
      (await invite({ name: 'x', email: mail('sa'), role: 'SUPER_ADMIN' }))
        .status,
    ).toBe(400);
    for (const permission of ['team.manage', 'settings.manage', 'audit.view']) {
      const result = await invite({
        name: 'x',
        email: mail(`perm-${permission.split('.')[0]}`),
        role: 'ADMIN',
        permissions: [permission],
      });
      expect([permission, result.status]).toEqual([permission, 400]);
    }
    // Existing team members cannot be re-invited.
    expect(
      (await invite({ name: 'x', email: mail('cust'), role: 'ADMIN' })).status,
    ).toBe(409);

    // The database refuses it too, whatever the application does.
    await expect(
      prisma.adminInvitation.create({
        data: {
          email: mail('sa-db'),
          activeEmail: mail('sa-db'),
          name: 'x',
          role: 'SUPER_ADMIN',
          tokenHash: 'a'.repeat(64),
          expiresAt: new Date(Date.now() + 60_000),
        },
      }),
    ).rejects.toThrow();
    // Raw tokens can never be stored, only SHA-256 hashes.
    await expect(
      prisma.adminInvitation.create({
        data: {
          email: mail('raw-db'),
          activeEmail: mail('raw-db'),
          name: 'x',
          role: 'ADMIN',
          tokenHash: randomBytes(32).toString('base64url'),
          expiresAt: new Date(Date.now() + 60_000),
        },
      }),
    ).rejects.toThrow();
  });

  it('10. non-owners cannot use any team or invitation API', async () => {
    const pmId = (
      await prisma.user.findUniqueOrThrow({ where: { email: mail('cust') } })
    ).id;
    const superId = (
      await prisma.user.findUniqueOrThrow({ where: { email: SUPER_EMAIL } })
    ).id;
    for (const who of ['pm', 'mkt']) {
      const calls = [
        request(server).get('/admin/team').set(auth(who)),
        request(server).get('/admin/team/invitations').set(auth(who)),
        request(server)
          .post('/admin/team/invite')
          .set(auth(who))
          .send({ name: 'x', email: mail('x'), role: 'ADMIN' }),
        request(server)
          .post(`/admin/team/invitations/${customerInviteId}/resend`)
          .set(auth(who)),
        request(server)
          .post(`/admin/team/invitations/${customerInviteId}/revoke`)
          .set(auth(who)),
        request(server).post(`/admin/team/${superId}/suspend`).set(auth(who)),
        request(server).delete(`/admin/team/${superId}`).set(auth(who)),
        request(server)
          .patch(`/admin/team/${superId}`)
          .set(auth(who))
          .send({ role: 'ADMIN' }),
        request(server)
          .patch(`/admin/team/${pmId}`)
          .set(auth(who))
          .send({ permissions: ['team.manage'] }),
      ];
      for (const response of await Promise.all(calls)) {
        expect([who, response.status]).toEqual([who, 403]);
      }
    }
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: SUPER_EMAIL },
    });
    expect(owner.role).toBe('SUPER_ADMIN');
    expect(owner.isActive).toBe(true);
  });

  it('11. product writes are audited with the acting staff member', async () => {
    const created = await request(server)
      .post('/products')
      .set(auth('pm'))
      .send({
        name: `Invite Dress ${run}`,
        price: 499,
        category: 'Dresses',
        stock: 2,
        images: [
          { url: `http://localhost:3000/uploads/products/${randomUUID()}.png` },
        ],
      });
    expect(created.status).toBe(201);
    const productId = (created.body as { id: number }).id;
    const pmId = (
      await prisma.user.findUniqueOrThrow({ where: { email: mail('cust') } })
    ).id;

    const log = await prisma.adminActivityLog.findFirst({
      where: { action: 'PRODUCT_CREATED', targetId: String(productId) },
    });
    expect(log?.actorId).toBe(pmId);
    expect(JSON.stringify(log?.details)).not.toContain('499');
  });

  it('12. a suspended admin loses access immediately', async () => {
    const pmId = (
      await prisma.user.findUniqueOrThrow({ where: { email: mail('cust') } })
    ).id;
    expect(
      (await request(server).get('/products/admin').set(auth('pm'))).status,
    ).toBe(200);
    const suspend = await request(server)
      .post(`/admin/team/${pmId}/suspend`)
      .set(auth('super'));
    expect(suspend.status).toBe(201);
    expect(
      (await request(server).get('/products/admin').set(auth('pm'))).status,
    ).toBe(401);
    expect((await adminLogin(mail('cust'), passwords.pm)).status).toBe(401);

    const reactivate = await request(server)
      .post(`/admin/team/${pmId}/reactivate`)
      .set(auth('super'));
    expect(reactivate.status).toBe(201);
  });

  it('12b. an invited ADMIN gets only the dashboard until the owner grants more', async () => {
    // Full owner flow with mocked e-mail delivery (nothing leaves the process).
    fakeMail.use('resend', true);
    const response = await invite({
      name: 'Plain Admin',
      email: mail('admin'),
      role: 'ADMIN',
    });
    expect(response.status).toBe(201);
    const invited = response.body as InviteResponse;
    expect(invited.emailSent).toBe(true);
    expect(invited).not.toHaveProperty('setupUrl');
    expect(invited.invitation.deliveredByEmail).toBe(true);
    // No account exists before acceptance.
    expect(await prisma.user.count({ where: { email: mail('admin') } })).toBe(
      0,
    );
    passwords.admin = pw();
    const accept = await request(server)
      .post('/auth/invitation/accept')
      .send({
        token: tokenFrom(fakeMail.lastLinkTo(mail('admin'))!),
        password: passwords.admin,
      });
    expect(accept.status).toBe(200);
    const login = await adminLogin(mail('admin'), passwords.admin);
    expect(login.status).toBe(201);
    tokens.admin = (login.body as { accessToken: string }).accessToken;

    const me = await request(server).get('/auth/me').set(auth('admin'));
    expect((me.body as { role: string }).role).toBe('ADMIN');
    expect((me.body as { permissions: string[] }).permissions).toEqual([
      'dashboard.view',
    ]);

    const get = (url: string) => request(server).get(url).set(auth('admin'));
    expect((await get('/admin/dashboard')).status).toBe(200);
    const unassigned = [
      '/orders',
      '/custom-orders',
      '/customers',
      '/products/admin',
      '/admin/categories',
      '/admin/inventory',
      '/admin/reports/overview',
      '/carousel/admin',
      '/contact',
      // Owner-only, never grantable.
      '/admin/team',
      '/admin/team/invitations',
      '/admin/settings',
      '/admin/audit-logs',
      '/admin/login-history',
    ];
    for (const url of unassigned) {
      expect([url, (await get(url)).status]).toEqual([url, 403]);
    }

    // The owner grants one module explicitly: only that one opens.
    const adminId = (
      await prisma.user.findUniqueOrThrow({ where: { email: mail('admin') } })
    ).id;
    const grant = await request(server)
      .patch(`/admin/team/${adminId}`)
      .set(auth('super'))
      .send({ permissions: ['orders.view'] });
    expect(grant.status).toBe(200);
    // A permission change ends existing sessions; sign in again.
    expect((await get('/orders')).status).toBe(401);
    tokens.admin = (
      (await adminLogin(mail('admin'), passwords.admin)).body as {
        accessToken: string;
      }
    ).accessToken;
    expect((await get('/orders')).status).toBe(200);
    for (const url of ['/customers', '/products/admin', '/admin/settings']) {
      expect([url, (await get(url)).status]).toEqual([url, 403]);
    }
    // Owner-only permissions cannot be granted to an ADMIN.
    const restricted = await request(server)
      .patch(`/admin/team/${adminId}`)
      .set(auth('super'))
      .send({ permissions: ['orders.view', 'team.manage'] });
    expect(restricted.status).toBe(400);
    expect((await get('/admin/team')).status).toBe(403);

    // The Super Admin keeps full access.
    for (const url of [
      '/orders',
      '/customers',
      '/admin/settings',
      '/admin/team',
    ]) {
      const status = (await request(server).get(url).set(auth('super'))).status;
      expect([url, status]).toEqual([url, 200]);
    }
  });

  it('13. the audit log records the lifecycle and never a token or password', async () => {
    const logs = await prisma.adminActivityLog.findMany({
      where: {
        OR: [
          { targetType: 'AdminInvitation' },
          { action: { startsWith: 'ADMIN_' } },
        ],
      },
    });
    const actions = new Set(logs.map((entry) => entry.action));
    for (const expected of [
      'INVITATION_CREATED',
      'INVITATION_EMAIL_FAILED',
      'INVITATION_SENT',
      'INVITATION_RESENT',
      'INVITATION_REVOKED',
      'INVITATION_ACCEPTED',
      'ADMIN_SUSPENDED',
      'ADMIN_REACTIVATED',
    ]) {
      expect([expected, actions.has(expected)]).toEqual([expected, true]);
    }
    const text = JSON.stringify(logs);
    expect(rawTokens.length).toBeGreaterThan(3);
    for (const token of rawTokens) {
      expect(text.includes(token)).toBe(false);
    }
    for (const password of Object.values(passwords)) {
      expect(text.includes(password)).toBe(false);
    }
  });
});
