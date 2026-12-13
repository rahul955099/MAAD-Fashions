// RBAC INTEGRATION TESTS - run only through `npm run local:test:db`
// (isolated maad_local_test database).
import { randomBytes, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app-setup';
import { PrismaService } from '../../src/prisma/prisma.service';
import { requestSuperAdminSetup } from './super-admin-setup.helper';

if (
  process.env.RUN_DB_TESTS !== '1' ||
  new URL(process.env.DATABASE_URL ?? 'postgres://x/none').pathname !==
    '/maad_local_test'
) {
  throw new Error('RBAC tests must run through `npm run local:test:db`.');
}

const run = randomBytes(4).toString('hex');
const SUPER_EMAIL = 'super-admin@maad-test.invalid';
const pw = () => `Rb${randomBytes(9).toString('base64url')}7Q`;

type Member = { id: number; role: string };

describe('Super Admin and admin team RBAC (maad_local_test)', () => {
  let app: INestApplication;
  let server: App;
  let prisma: PrismaService;
  const tokens: Record<string, string> = {};
  const members: Record<string, Member> = {};
  const passwords: Record<string, string> = {};

  const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
  const tokenFrom = (url: string) => new URL(url).hash.replace('#token=', '');

  // Invitations: no account exists until the invitee accepts the link.
  async function acceptAndLogin(
    who: string,
    email: string,
    inviteToken: string,
  ) {
    passwords[who] = pw();
    const accept = await request(server)
      .post('/auth/invitation/accept')
      .send({ token: inviteToken, password: passwords[who] });
    expect(accept.status).toBe(200);

    const login = await request(server)
      .post('/auth/admin-login')
      .send({ email, password: passwords[who] });
    expect(login.status).toBe(201);
    tokens[who] = (login.body as { accessToken: string }).accessToken;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      // This suite logs in many accounts from one address; the real limit
      // (5 per minute) would turn later logins into 429s. Rate limiting
      // itself is unchanged outside this test module.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as App;
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. bootstraps exactly one Super Admin through the backend-only script', async () => {
    const setupToken = requestSuperAdminSetup(SUPER_EMAIL);

    // The setup link cannot be reused after it is consumed.
    passwords.super = pw();
    const setup = await request(server)
      .post('/auth/super-admin-setup/complete')
      .send({ token: setupToken, password: passwords.super });
    expect(setup.status).toBe(200);
    const reuse = await request(server)
      .post('/auth/super-admin-setup/complete')
      .send({ token: setupToken, password: pw() });
    expect(reuse.status).toBe(400);
    const login = await request(server)
      .post('/auth/admin-login')
      .send({ email: SUPER_EMAIL, password: passwords.super });
    expect(login.status).toBe(201);
    tokens.super = (login.body as { accessToken: string }).accessToken;

    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);

    // A second Super Admin is impossible even directly in the database.
    // The trigger raises unique_violation; Prisma reports that as a generic
    // unique-constraint error, so check the error and that nothing was added.
    await expect(
      prisma.user.create({
        data: {
          name: 'x',
          email: `second-super-${run}@x.invalid`,
          passwordHash: 'x',
          role: 'SUPER_ADMIN',
        },
      }),
    ).rejects.toThrow(/Only one Super Admin|Unique constraint failed/);
    expect(await prisma.user.count({ where: { role: 'SUPER_ADMIN' } })).toBe(1);
  });

  it('2. Super Admin can reach every admin module and sees revenue', async () => {
    for (const route of [
      '/admin/team',
      '/admin/team/meta',
      '/admin/audit-logs',
      '/orders',
      '/customers',
      '/products/admin',
      '/contact',
      '/carousel/admin',
    ]) {
      const response = await request(server).get(route).set(auth('super'));
      expect([route, response.status]).toEqual([route, 200]);
    }
    const dashboard = await request(server)
      .get('/admin/dashboard')
      .set(auth('super'));
    expect(
      typeof (dashboard.body as { stats: { totalSales: unknown } }).stats
        .totalSales,
    ).toBe('number');
  });

  it('3-4. Super Admin invites team members and assigns permissions', async () => {
    for (const [who, role] of [
      ['pm', 'PRODUCT_MANAGER'],
      ['om', 'ORDER_MANAGER'],
      ['cs', 'CUSTOMER_SUPPORT'],
      ['rm', 'REPORTS_MANAGER'],
    ] as const) {
      const email = `${who}-${run}@maad-test.invalid`;
      const invite = await request(server)
        .post('/admin/team/invite')
        .set(auth('super'))
        .send({ name: `Team ${who}`, email, role });
      expect(invite.status).toBe(201);
      // E-mail is not configured in tests: the owner gets the link once.
      const body = invite.body as {
        invitation: { role: string; status: string };
        emailSent: boolean;
        setupUrl: string;
      };
      expect(body.invitation.role).toBe(role);
      expect(body.invitation.status).toBe('PENDING');
      expect(body.emailSent).toBe(false);
      // Inviting creates no account.
      expect(await prisma.user.count({ where: { email } })).toBe(0);
      await acceptAndLogin(who, email, tokenFrom(body.setupUrl));
      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      members[who] = { id: user.id, role: user.role };
      expect(user.role).toBe(role);
    }

    // Grant the order manager an extra permission.
    const grant = await request(server)
      .patch(`/admin/team/${members.om.id}`)
      .set(auth('super'))
      .send({ permissions: ['reports.view'] });
    expect(grant.status).toBe(200);
    // Access changes end existing sessions; log in again.
    const relogin = await request(server)
      .post('/auth/admin-login')
      .send({ email: `om-${run}@maad-test.invalid`, password: passwords.om });
    tokens.om = (relogin.body as { accessToken: string }).accessToken;
  });

  it('5. Product Manager manages products but cannot see finance or other modules', async () => {
    const dashboard = await request(server)
      .get('/admin/dashboard')
      .set(auth('pm'));
    expect(dashboard.status).toBe(200);
    expect(
      (dashboard.body as { stats: { totalSales: unknown } }).stats.totalSales,
    ).toBeNull();

    const product = await request(server)
      .post('/products')
      .set(auth('pm'))
      .send({
        name: `RBAC Dress ${run}`,
        price: 999,
        category: 'Dresses',
        stock: 3,
        images: [
          { url: `http://localhost:3000/uploads/products/${randomUUID()}.png` },
        ],
      });
    expect(product.status).toBe(201);
    const created = product.body as { id: number; images: { id: number }[] };

    // Publish toggle: only the visibility flag changes; images are kept.
    const hidden = await request(server)
      .patch(`/products/${created.id}/published`)
      .set(auth('pm'))
      .send({ published: false });
    expect(hidden.status).toBe(200);
    const hiddenBody = hidden.body as {
      isActive: boolean;
      images: { id: number }[];
    };
    expect(hiddenBody.isActive).toBe(false);
    expect(hiddenBody.images.map((i) => i.id)).toEqual(
      created.images.map((i) => i.id),
    );
    // The audit row is written in the background after the response.
    const auditWhere = {
      action: 'PRODUCT_PUBLISHED_CHANGED',
      targetId: String(created.id),
      actorId: members.pm.id,
    };
    let audited = 0;
    for (let i = 0; i < 40 && audited === 0; i += 1) {
      audited = await prisma.adminActivityLog.count({ where: auditWhere });
      if (audited === 0) await new Promise((r) => setTimeout(r, 50));
    }
    expect(audited).toBe(1);
    const invalid = await request(server)
      .patch(`/products/${created.id}/published`)
      .set(auth('pm'))
      .send({ published: 'yes' });
    expect(invalid.status).toBe(400);
    const notAllowed = await request(server)
      .patch(`/products/${created.id}/published`)
      .set(auth('om'))
      .send({ published: true });
    expect(notAllowed.status).toBe(403);

    for (const route of [
      '/orders',
      '/customers',
      '/admin/team',
      '/admin/audit-logs',
    ]) {
      const response = await request(server).get(route).set(auth('pm'));
      expect([route, response.status]).toEqual([route, 403]);
    }
  });

  it('6. Order Manager processes orders but cannot manage the team', async () => {
    expect((await request(server).get('/orders').set(auth('om'))).status).toBe(
      200,
    );
    expect(
      (await request(server).get('/customers').set(auth('om'))).status,
    ).toBe(200);
    expect(
      (await request(server).get('/admin/team').set(auth('om'))).status,
    ).toBe(403);
    const escalate = await request(server)
      .patch(`/admin/team/${members.om.id}`)
      .set(auth('om'))
      .send({ role: 'ADMIN' });
    expect(escalate.status).toBe(403);
    expect(
      (await request(server).post('/products').set(auth('om')).send({})).status,
    ).toBe(403);
  });

  it('7. Customer Support cannot use Super Admin controls', async () => {
    expect((await request(server).get('/contact').set(auth('cs'))).status).toBe(
      200,
    );
    for (const route of [
      '/admin/team',
      '/admin/audit-logs',
      '/admin/team/meta',
    ]) {
      expect((await request(server).get(route).set(auth('cs'))).status).toBe(
        403,
      );
    }
    const invite = await request(server)
      .post('/admin/team/invite')
      .set(auth('cs'))
      .send({ name: 'x', email: `x-${run}@x.invalid`, role: 'ADMIN' });
    expect(invite.status).toBe(403);
  });

  it('8. ordinary customers cannot access any admin API', async () => {
    const email = `customer-${run}@maad-test.invalid`;
    const password = pw();
    await request(server)
      .post('/auth/register')
      .send({ name: 'Cust', email, password });
    const login = await request(server)
      .post('/auth/login')
      .send({ email, password });
    tokens.customer = (login.body as { accessToken: string }).accessToken;

    for (const route of [
      '/admin/dashboard',
      '/admin/team',
      '/admin/audit-logs',
      '/orders',
      '/customers',
      '/products/admin',
    ]) {
      expect(
        (await request(server).get(route).set(auth('customer'))).status,
      ).toBe(403);
    }
    // Role cannot be changed through the profile endpoint.
    const self = await request(server)
      .patch('/auth/me')
      .set(auth('customer'))
      .send({ role: 'SUPER_ADMIN' });
    expect(self.status).toBe(400);
  });

  it('9. a suspended admin cannot log in or keep using an existing session', async () => {
    const before = await request(server).get('/orders').set(auth('om'));
    expect(before.status).toBe(200);

    const suspend = await request(server)
      .post(`/admin/team/${members.om.id}/suspend`)
      .set(auth('super'));
    expect(suspend.status).toBe(201);

    expect((await request(server).get('/orders').set(auth('om'))).status).toBe(
      401,
    );
    const login = await request(server)
      .post('/auth/admin-login')
      .send({ email: `om-${run}@maad-test.invalid`, password: passwords.om });
    expect(login.status).toBe(401);
  });

  it('10. nobody can create or become another Super Admin, or change themselves', async () => {
    const inviteSuper = await request(server)
      .post('/admin/team/invite')
      .set(auth('super'))
      .send({ name: 'x', email: `sa-${run}@x.invalid`, role: 'SUPER_ADMIN' });
    expect(inviteSuper.status).toBe(400);

    const promote = await request(server)
      .patch(`/admin/team/${members.pm.id}`)
      .set(auth('super'))
      .send({ role: 'SUPER_ADMIN' });
    expect(promote.status).toBe(400);

    const grantTeam = await request(server)
      .patch(`/admin/team/${members.pm.id}`)
      .set(auth('super'))
      .send({ permissions: ['admin.manage'] });
    expect(grantTeam.status).toBe(400);

    const superId = (
      await prisma.user.findUniqueOrThrow({ where: { email: SUPER_EMAIL } })
    ).id;
    const selfSuspend = await request(server)
      .post(`/admin/team/${superId}/suspend`)
      .set(auth('super'));
    expect(selfSuspend.status).toBe(403);

    await expect(
      prisma.user.update({ where: { id: superId }, data: { role: 'ADMIN' } }),
    ).rejects.toThrow(/cannot be demoted/);
  });

  it('11. sensitive actions are recorded in the audit log (Super Admin only)', async () => {
    const actions = (
      await prisma.adminActivityLog.findMany({
        where: {
          OR: [
            {
              targetId: { in: Object.values(members).map((m) => String(m.id)) },
            },
            { action: { startsWith: 'SUPER_ADMIN_' } },
            { actorId: { in: Object.values(members).map((m) => m.id) } },
          ],
        },
        select: { action: true },
      })
    ).map((entry) => entry.action);
    for (const expected of [
      'SUPER_ADMIN_BOOTSTRAPPED',
      'INVITATION_ACCEPTED',
      'ADMIN_ROLE_CHANGED',
      'ADMIN_SUSPENDED',
      'ACCOUNT_SETUP_COMPLETED',
    ]) {
      if (expected === 'SUPER_ADMIN_BOOTSTRAPPED') {
        // A fresh database assigns the role; on later runs the same e-mail
        // already is the Super Admin and the link only sets a password.
        expect(
          actions.some(
            (a) => a === expected || a === 'SUPER_ADMIN_PASSWORD_SET',
          ),
        ).toBe(true);
      } else if (expected !== 'ACCOUNT_SETUP_COMPLETED') {
        expect(actions).toContain(expected);
      }
    }
    expect(
      await prisma.adminActivityLog.count({
        where: { action: 'ACCOUNT_SETUP_COMPLETED' },
      }),
    ).toBeGreaterThan(0);
    expect(
      await prisma.adminActivityLog.count({
        where: { action: 'INVITATION_CREATED' },
      }),
    ).toBeGreaterThan(0);

    const failed = await prisma.loginEvent.count({
      where: {
        email: `om-${run}@maad-test.invalid`,
        success: false,
        reason: 'suspended',
      },
    });
    expect(failed).toBe(1);

    const logs = await request(server)
      .get('/admin/audit-logs?limit=5')
      .set(auth('super'));
    expect(logs.status).toBe(200);
    expect((logs.body as { total: number }).total).toBeGreaterThan(0);
  });

  it('12. the dashboard reports real database figures', async () => {
    const dashboard = await request(server)
      .get('/admin/dashboard')
      .set(auth('super'));
    const stats = (dashboard.body as { stats: Record<string, unknown> }).stats;
    // The dashboard counts active products only (inactive ones are hidden).
    const products = await prisma.product.count({ where: { isActive: true } });
    const orders = await prisma.order.count();
    expect(JSON.stringify(stats)).toContain(String(products));
    expect(JSON.stringify(stats)).toContain(String(orders));
  });

  it('13. the overview returns only the sections each role may see', async () => {
    type Overview = Record<string, unknown> & {
      orders: { total: number } | null;
      finance: { deliveredRevenue: number } | null;
      products: { active: number } | null;
      series: Record<string, unknown>[] | null;
    };
    const get = (who: string) =>
      request(server).get('/admin/overview?days=7').set(auth(who));

    const superView = (await get('super')).body as Overview;
    for (const key of [
      'orders',
      'finance',
      'customers',
      'products',
      'team',
      'activity',
    ]) {
      expect([key, superView[key]]).not.toEqual([key, null]);
    }
    expect(superView.orders?.total).toBe(await prisma.order.count());
    expect(superView.products?.active).toBe(
      await prisma.product.count({ where: { isActive: true } }),
    );
    expect(superView.series).toHaveLength(7);

    const pm = (await get('pm')).body as Overview;
    expect(pm.products).not.toBeNull();
    for (const key of ['orders', 'finance', 'customers', 'team', 'activity']) {
      expect([key, pm[key]]).toEqual([key, null]);
    }

    // Customer Support: no revenue without finance.view.
    const cs = (await get('cs')).body as Overview;
    expect(cs.finance).toBeNull();
    expect(cs.orders).not.toBeNull();

    // Reports Manager: revenue, but no customer records or team data.
    const rm = (await get('rm')).body as Overview;
    expect(rm.finance).not.toBeNull();
    expect(rm.customers).toBeNull();
    expect(rm.team).toBeNull();

    expect(
      (await request(server).get('/admin/overview?days=12').set(auth('super')))
        .status,
    ).toBe(400);
    expect((await get('customer')).status).toBe(403);
    expect((await request(server).get('/admin/overview')).status).toBe(401);
  });

  it('14. login history and audit filters are Super Admin only and leak no secrets', async () => {
    const history = await request(server)
      .get('/admin/login-history?limit=100&success=false')
      .set(auth('super'));
    expect(history.status).toBe(200);
    const body = history.body as {
      items: Record<string, unknown>[];
      total: number;
    };
    expect(body.total).toBeGreaterThan(0);
    expect(body.items.every((item) => item.success === false)).toBe(true);
    const text = JSON.stringify(body);
    for (const secret of [
      'passwordHash',
      'password',
      'resetPasswordToken',
      'tokenVersion',
      'accessToken',
    ]) {
      expect([secret, text.includes(`"${secret}"`)]).toEqual([secret, false]);
    }
    for (const [who, value] of Object.entries(passwords)) {
      expect([who, text.includes(value)]).toEqual([who, false]);
    }

    const filtered = await request(server)
      .get('/admin/audit-logs?action=INVITATION_CREATED&limit=50')
      .set(auth('super'));
    expect(filtered.status).toBe(200);
    const entries = (filtered.body as { items: { action: string }[] }).items;
    expect(entries.length).toBeGreaterThan(0);
    expect(
      entries.every((entry) => entry.action === 'INVITATION_CREATED'),
    ).toBe(true);

    const options = await request(server)
      .get('/admin/audit-logs/filters')
      .set(auth('super'));
    expect((options.body as { actions: string[] }).actions).toContain(
      'INVITATION_CREATED',
    );

    expect(
      (
        await request(server)
          .get('/admin/audit-logs?from=2026-12-09&to=2026-12-01')
          .set(auth('super'))
      ).status,
    ).toBe(400);

    for (const who of ['pm', 'cs', 'rm', 'customer']) {
      for (const route of [
        '/admin/login-history',
        '/admin/audit-logs/filters',
      ]) {
        const response = await request(server).get(route).set(auth(who));
        expect([who, route, response.status]).toEqual([who, route, 403]);
      }
    }
  });

  it('15. audit history cannot be edited or deleted through the API', async () => {
    const entry = await prisma.adminActivityLog.findFirstOrThrow();
    for (const method of ['patch', 'put', 'delete'] as const) {
      const response = await request(server)
        [method](`/admin/audit-logs/${entry.id}`)
        .set(auth('super'))
        .send({ action: 'TAMPERED' });
      expect([method, response.status]).toEqual([method, 404]);
    }
    const unchanged = await prisma.adminActivityLog.findUniqueOrThrow({
      where: { id: entry.id },
    });
    expect(unchanged.action).toBe(entry.action);
  });

  it('16. a Reports Manager cannot manage admin accounts or escalate', async () => {
    expect(
      (await request(server).get('/admin/team').set(auth('rm'))).status,
    ).toBe(403);
    const self = await request(server)
      .patch(`/admin/team/${members.rm.id}`)
      .set(auth('rm'))
      .send({ permissions: ['admin.manage'] });
    expect(self.status).toBe(403);
    const me = await request(server).get('/auth/me').set(auth('rm'));
    expect((me.body as { role: string }).role).toBe('REPORTS_MANAGER');
    expect((me.body as { permissions: string[] }).permissions).not.toContain(
      'admin.manage',
    );
    expect(me.body).not.toHaveProperty('passwordHash');
  });
});
