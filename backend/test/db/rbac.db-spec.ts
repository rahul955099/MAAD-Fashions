// OWNER + ADMIN INTEGRATION TESTS - run only through `npm run local:test:db`
// (isolated maad_local_test database).
//
// Two staff roles exist: SUPER_ADMIN (the one store owner) and ADMIN (any
// number, all with the same full operational access). Only the owner manages
// the team and can transfer ownership. Every check here goes through the real
// API and database (guards, triggers, transactions).
import { randomBytes, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app-setup';
import { OPERATIONAL_PERMISSIONS } from '../../src/auth/permissions';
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
const ADMIN_COUNT = 12; // "at least 10" administrators
const pw = () => `Rb${randomBytes(9).toString('base64url')}7Q`;
const TRANSFER = 'TRANSFER OWNERSHIP';

// Owner-only API routes (Admin Team, ownership, audit, settings).
const OWNER_ONLY_GETS = [
  '/admin/team',
  '/admin/team/invitations',
  '/admin/audit-logs',
  '/admin/audit-logs/filters',
  '/admin/login-history',
  '/admin/settings',
];

// Operational API routes every ADMIN must be able to use.
const OPERATIONAL_GETS = [
  '/admin/dashboard',
  '/admin/overview?days=7',
  '/products/admin',
  '/admin/categories',
  '/admin/inventory',
  '/admin/inventory/summary',
  '/orders',
  '/custom-orders',
  '/customers',
  '/contact',
  '/carousel/admin',
  '/style-stories/admin/all',
  '/admin/reports/overview',
];

describe('Owner and administrators (maad_local_test)', () => {
  let app: INestApplication;
  let server: App;
  let prisma: PrismaService;
  const tokens: Record<string, string> = {};
  const ids: Record<string, number> = {};
  const emails: Record<string, string> = {};
  const passwords: Record<string, string> = {};
  const admins: string[] = [];

  const auth = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
  const tokenFrom = (url: string) => new URL(url).hash.replace('#token=', '');

  async function signIn(who: string) {
    const login = await request(server)
      .post('/auth/login')
      .send({ email: emails[who], password: passwords[who] });
    expect([who, login.status]).toEqual([who, 201]);
    tokens[who] = (login.body as { accessToken: string }).accessToken;
    return login.body as {
      user: { id: number; role: string; permissions: string[] };
    };
  }

  const ownerCount = () =>
    prisma.user.count({ where: { role: 'SUPER_ADMIN' } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      // This suite signs in many accounts from one address; the real limit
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
    // Other suites expect SUPER_EMAIL to be the owner. If a test failed
    // mid-transfer, hand ownership back through the real API.
    const owner = await prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
      select: { email: true },
    });
    if (owner && owner.email !== SUPER_EMAIL) {
      const who = Object.keys(emails).find((k) => emails[k] === owner.email);
      if (who) {
        await signIn(who);
        await request(server)
          .post('/admin/team/transfer-ownership')
          .set(auth(who))
          .send({
            newOwnerId: ids.super,
            currentPassword: passwords[who],
            confirmation: TRANSFER,
          });
      }
    }
    await app.close();
  });

  it('1. bootstraps exactly one owner through the backend-only script', async () => {
    const setupToken = requestSuperAdminSetup(SUPER_EMAIL);
    passwords.super = pw();
    emails.super = SUPER_EMAIL;
    const setup = await request(server)
      .post('/auth/super-admin-setup/complete')
      .send({ token: setupToken, password: passwords.super });
    expect(setup.status).toBe(200);
    const reuse = await request(server)
      .post('/auth/super-admin-setup/complete')
      .send({ token: setupToken, password: pw() });
    expect(reuse.status).toBe(400);

    const me = await signIn('super');
    ids.super = me.user.id;
    expect(me.user.role).toBe('SUPER_ADMIN');
    expect(await ownerCount()).toBe(1);

    // A second owner is impossible even directly in the database.
    await expect(
      prisma.user.create({
        data: {
          name: 'x',
          email: `second-super-${run}@x.invalid`,
          passwordHash: 'x',
          role: 'SUPER_ADMIN',
        },
      }),
    ).rejects.toThrow(/Only one owner|Unique constraint failed/);
    expect(await ownerCount()).toBe(1);
  });

  it('2. the owner reaches every admin module, including owner-only ones', async () => {
    for (const route of [...OPERATIONAL_GETS, ...OWNER_ONLY_GETS]) {
      const response = await request(server).get(route).set(auth('super'));
      expect([route, response.status]).toEqual([route, 200]);
    }
  });

  it('3. the old role and permission system is gone from the API', async () => {
    // No role-options endpoint and no role/permission editing route.
    expect(
      (await request(server).get('/admin/team/meta').set(auth('super'))).status,
    ).toBe(404);
    expect(
      (
        await request(server)
          .patch(`/admin/team/${ids.super}`)
          .set(auth('super'))
          .send({ permissions: ['reports.view'] })
      ).status,
    ).toBe(404);

    // Invitations accept no retired role, no owner role, no permissions.
    for (const body of [
      { role: 'PRODUCT_MANAGER' },
      { role: 'ORDER_MANAGER' },
      { role: 'SUPER_ADMIN' },
      { role: 'CUSTOMER' },
      { permissions: ['reports.view'] },
      { permissions: ['admin.manage'] },
    ]) {
      const invite = await request(server)
        .post('/admin/team/invite')
        .set(auth('super'))
        .send({ name: 'x', email: `old-${run}@maad-test.invalid`, ...body });
      expect([JSON.stringify(body), invite.status]).toEqual([
        JSON.stringify(body),
        400,
      ]);
    }
    expect(
      await prisma.adminInvitation.count({
        where: { email: `old-${run}@maad-test.invalid` },
      }),
    ).toBe(0);

    // The database itself only knows three roles.
    const roles = await prisma.$queryRaw<{ value: string }[]>`
      SELECT unnest(enum_range(NULL::"UserRole"))::text AS value`;
    expect(roles.map((r) => r.value).sort()).toEqual([
      'ADMIN',
      'CUSTOMER',
      'SUPER_ADMIN',
    ]);
  });

  it(`4. the owner invites ${ADMIN_COUNT} administrators; every one is a full ADMIN`, async () => {
    for (let i = 1; i <= ADMIN_COUNT; i += 1) {
      const who = `a${i}`;
      admins.push(who);
      emails[who] = `admin${i}-${run}@maad-test.invalid`;
      const invite = await request(server)
        .post('/admin/team/invite')
        .set(auth('super'))
        .send({ name: `Admin ${i}`, email: emails[who] });
      expect([who, invite.status]).toEqual([who, 201]);
      const body = invite.body as {
        invitation: { role: string; status: string };
        setupUrl: string;
      };
      expect(body.invitation.role).toBe('ADMIN');
      // Inviting creates no account.
      expect(await prisma.user.count({ where: { email: emails[who] } })).toBe(
        0,
      );
      passwords[who] = pw();
      const accept = await request(server)
        .post('/auth/invitation/accept')
        .send({ token: tokenFrom(body.setupUrl), password: passwords[who] });
      expect([who, accept.status]).toEqual([who, 200]);

      const me = await signIn(who);
      ids[who] = me.user.id;
      expect(me.user.role).toBe('ADMIN');
      expect([...me.user.permissions].sort()).toEqual(
        [...OPERATIONAL_PERMISSIONS].sort(),
      );
    }

    const team = await request(server).get('/admin/team').set(auth('super'));
    const members = team.body as { id: number; role: string }[];
    for (const who of admins) {
      const member = members.find((m) => m.id === ids[who]);
      expect([who, member?.role]).toEqual([who, 'ADMIN']);
      // No per-person permission data is exposed any more.
      expect(member).not.toHaveProperty('permissions');
    }
    expect(members.filter((m) => m.role === 'SUPER_ADMIN')).toHaveLength(1);
    expect(
      members.filter((m) => m.role === 'ADMIN').length,
    ).toBeGreaterThanOrEqual(ADMIN_COUNT);
  });

  it('5. every administrator can use every operational module', async () => {
    for (const who of admins) {
      for (const route of OPERATIONAL_GETS) {
        const response = await request(server).get(route).set(auth(who));
        expect([who, route, response.status]).toEqual([who, route, 200]);
      }
    }
    // Revenue is visible to administrators; team and audit data are not.
    const overview = (
      await request(server).get('/admin/overview?days=7').set(auth('a1'))
    ).body as Record<string, unknown>;
    expect(overview.finance).not.toBeNull();
    expect(overview.orders).not.toBeNull();
    expect(overview.customers).not.toBeNull();
    expect(overview.team).toBeNull();
    expect(overview.activity).toBeNull();
    const dashboard = (
      await request(server).get('/admin/dashboard').set(auth('a1'))
    ).body as { stats: { totalSales: unknown } };
    expect(typeof dashboard.stats.totalSales).toBe('number');
  });

  it('6. an administrator adds, edits, hides and deletes a product', async () => {
    const product = await request(server)
      .post('/products')
      .set(auth('a1'))
      .send({
        name: `Admin Dress ${run}`,
        price: 999,
        category: 'Dresses',
        stock: 3,
        images: [
          { url: `http://localhost:3000/uploads/products/${randomUUID()}.png` },
        ],
      });
    expect(product.status).toBe(201);
    const created = product.body as { id: number; images: { id: number }[] };

    // A different administrator can edit it (no per-person scopes).
    const edited = await request(server)
      .patch(`/products/${created.id}`)
      .set(auth('a2'))
      .send({
        name: `Admin Dress ${run} (edited)`,
        price: 1099,
        category: 'Dresses',
        status: 'Active',
      });
    expect(edited.status).toBe(200);
    expect(Number((edited.body as { price: unknown }).price)).toBe(1099);

    const hidden = await request(server)
      .patch(`/products/${created.id}/published`)
      .set(auth('a3'))
      .send({ published: false });
    expect(hidden.status).toBe(200);
    expect((hidden.body as { isActive: boolean }).isActive).toBe(false);

    const removed = await request(server)
      .delete(`/products/${created.id}`)
      .set(auth('a4'));
    expect(removed.status).toBe(200);
  });

  it('7. administrators are refused every owner-only route with 403', async () => {
    for (const who of ['a1', 'a5', `a${ADMIN_COUNT}`]) {
      for (const route of OWNER_ONLY_GETS) {
        const response = await request(server).get(route).set(auth(who));
        expect([who, route, response.status]).toEqual([who, route, 403]);
      }
      const attempts: Array<[string, () => request.Test]> = [
        [
          'invite',
          () =>
            request(server)
              .post('/admin/team/invite')
              .set(auth(who))
              .send({ name: 'x', email: `x-${run}@maad-test.invalid` }),
        ],
        [
          'suspend admin',
          () =>
            request(server)
              .post(`/admin/team/${ids.a2}/suspend`)
              .set(auth(who)),
        ],
        [
          'reactivate admin',
          () =>
            request(server)
              .post(`/admin/team/${ids.a2}/reactivate`)
              .set(auth(who)),
        ],
        [
          'remove admin',
          () => request(server).delete(`/admin/team/${ids.a2}`).set(auth(who)),
        ],
        [
          'suspend owner',
          () =>
            request(server)
              .post(`/admin/team/${ids.super}/suspend`)
              .set(auth(who)),
        ],
        [
          'transfer ownership',
          () =>
            request(server)
              .post('/admin/team/transfer-ownership')
              .set(auth(who))
              .send({
                newOwnerId: ids[who],
                currentPassword: passwords[who],
                confirmation: TRANSFER,
              }),
        ],
        [
          'store settings',
          () =>
            request(server).patch('/admin/settings').set(auth(who)).send({}),
        ],
      ];
      for (const [label, call] of attempts) {
        const response = await call();
        expect([who, label, response.status]).toEqual([who, label, 403]);
      }
    }
    // Nothing changed.
    expect(await ownerCount()).toBe(1);
    const a2 = await prisma.user.findUniqueOrThrow({ where: { id: ids.a2 } });
    expect([a2.role, a2.isActive]).toEqual(['ADMIN', true]);
  });

  it('8. signed-out requests get 401 and customers get 403', async () => {
    for (const route of [...OWNER_ONLY_GETS, ...OPERATIONAL_GETS]) {
      const response = await request(server).get(route);
      expect([route, response.status]).toEqual([route, 401]);
    }
    expect(
      (
        await request(server)
          .post('/admin/team/transfer-ownership')
          .send({ newOwnerId: 1, currentPassword: 'x', confirmation: TRANSFER })
      ).status,
    ).toBe(401);

    emails.customer = `customer-${run}@maad-test.invalid`;
    passwords.customer = pw();
    const register = await request(server).post('/auth/register').send({
      name: 'Cust',
      email: emails.customer,
      password: passwords.customer,
    });
    expect(register.status).toBe(201);
    const me = await signIn('customer');
    ids.customer = me.user.id;
    expect(me.user.role).toBe('CUSTOMER');
    for (const route of [...OWNER_ONLY_GETS, ...OPERATIONAL_GETS]) {
      const response = await request(server).get(route).set(auth('customer'));
      expect([route, response.status]).toEqual([route, 403]);
    }
    // The role cannot be changed through the profile endpoint.
    const self = await request(server)
      .patch('/auth/me')
      .set(auth('customer'))
      .send({ role: 'ADMIN' });
    expect(self.status).toBe(400);
    // Customers keep their own account access.
    expect(
      (await request(server).get('/auth/me').set(auth('customer'))).status,
    ).toBe(200);
  });

  it('9. suspending an administrator ends their sessions; reactivating restores sign-in', async () => {
    expect((await request(server).get('/orders').set(auth('a6'))).status).toBe(
      200,
    );
    const suspend = await request(server)
      .post(`/admin/team/${ids.a6}/suspend`)
      .set(auth('super'));
    expect(suspend.status).toBe(201);
    expect((await request(server).get('/orders').set(auth('a6'))).status).toBe(
      401,
    );
    const refused = await request(server)
      .post('/auth/login')
      .send({ email: emails.a6, password: passwords.a6 });
    expect(refused.status).toBe(401);

    const reactivate = await request(server)
      .post(`/admin/team/${ids.a6}/reactivate`)
      .set(auth('super'));
    expect(reactivate.status).toBe(201);
    await signIn('a6');
    expect((await request(server).get('/orders').set(auth('a6'))).status).toBe(
      200,
    );
  });

  it('10. removing an administrator keeps the account as a customer (same id)', async () => {
    const who = `a${ADMIN_COUNT}`;
    const remove = await request(server)
      .delete(`/admin/team/${ids[who]}`)
      .set(auth('super'));
    expect(remove.status).toBe(200);
    // The old staff session ends.
    expect((await request(server).get('/orders').set(auth(who))).status).toBe(
      401,
    );
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: ids[who] },
    });
    expect(user.role).toBe('CUSTOMER');
    const me = await signIn(who);
    expect([me.user.id, me.user.role]).toEqual([ids[who], 'CUSTOMER']);
    expect((await request(server).get('/orders').set(auth(who))).status).toBe(
      403,
    );
  });

  it('11. the owner account cannot be suspended, removed or changed by anyone', async () => {
    for (const response of [
      await request(server)
        .post(`/admin/team/${ids.super}/suspend`)
        .set(auth('super')),
      await request(server)
        .delete(`/admin/team/${ids.super}`)
        .set(auth('super')),
    ]) {
      expect(response.status).toBe(403);
    }
    // Database: no demotion outside a transfer, no deactivation, no delete.
    await expect(
      prisma.user.update({ where: { id: ids.super }, data: { role: 'ADMIN' } }),
    ).rejects.toThrow(/only change through an ownership transfer/);
    await expect(
      prisma.user.update({
        where: { id: ids.super },
        data: { role: 'CUSTOMER' },
      }),
    ).rejects.toThrow(/only change through an ownership transfer/);
    await expect(
      prisma.user.update({
        where: { id: ids.super },
        data: { isActive: false },
      }),
    ).rejects.toThrow(/cannot be deactivated/);
    await expect(
      prisma.user.delete({ where: { id: ids.super } }),
    ).rejects.toThrow(/cannot be deleted/);
    // Even with the transfer flag, a transaction that leaves no owner fails
    // at COMMIT and changes nothing.
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT set_config('maad.ownership_transfer', 'on', true)`;
        await tx.user.update({
          where: { id: ids.super },
          data: { role: 'ADMIN' },
        });
      }),
    ).rejects.toThrow(/exactly one active owner/);
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: ids.super },
    });
    expect([owner.role, owner.isActive]).toEqual(['SUPER_ADMIN', true]);
    expect(await ownerCount()).toBe(1);
  });

  it('12. ownership transfer refuses bad requests and changes nothing', async () => {
    const send = (body: Record<string, unknown>) =>
      request(server)
        .post('/admin/team/transfer-ownership')
        .set(auth('super'))
        .send(body);
    const valid = {
      newOwnerId: ids.a2,
      currentPassword: passwords.super,
      confirmation: TRANSFER,
    };

    expect(
      (await send({ ...valid, currentPassword: 'Wrong-pass-1' })).status,
    ).toBe(400);
    expect((await send({ ...valid, confirmation: 'yes' })).status).toBe(400);
    expect((await send({ ...valid, newOwnerId: ids.super })).status).toBe(400);
    expect((await send({ ...valid, newOwnerId: ids.customer })).status).toBe(
      404,
    );
    expect((await send({ ...valid, newOwnerId: 2_000_000_000 })).status).toBe(
      404,
    );

    // A suspended administrator cannot become the owner.
    await request(server)
      .post(`/admin/team/${ids.a7}/suspend`)
      .set(auth('super'));
    expect((await send({ ...valid, newOwnerId: ids.a7 })).status).toBe(400);
    await request(server)
      .post(`/admin/team/${ids.a7}/reactivate`)
      .set(auth('super'));

    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: ids.super },
    });
    expect(owner.role).toBe('SUPER_ADMIN');
    expect(await ownerCount()).toBe(1);
    expect(
      await prisma.adminActivityLog.count({
        where: {
          action: 'OWNERSHIP_TRANSFER_REAUTH_FAILED',
          actorId: ids.super,
        },
      }),
    ).toBeGreaterThan(0);
    // The owner's session still works after a wrong password.
    expect(
      (await request(server).get('/admin/team').set(auth('super'))).status,
    ).toBe(200);
  });

  it('13. ownership transfer: new owner, previous owner becomes ADMIN, both signed out', async () => {
    const before = await prisma.user.findMany({
      where: { id: { in: [ids.super, ids.a2] } },
      select: { id: true, email: true, createdAt: true, tokenVersion: true },
      orderBy: { id: 'asc' },
    });
    const oldOwnerToken = tokens.super;
    const oldAdminToken = tokens.a2;

    const transfer = await request(server)
      .post('/admin/team/transfer-ownership')
      .set(auth('super'))
      .send({
        newOwnerId: ids.a2,
        currentPassword: passwords.super,
        confirmation: TRANSFER,
      });
    expect(transfer.status).toBe(200);
    expect(transfer.body).toMatchObject({
      success: true,
      previousOwnerId: ids.super,
      newOwnerId: ids.a2,
    });

    const after = await prisma.user.findMany({
      where: { id: { in: [ids.super, ids.a2] } },
      select: {
        id: true,
        email: true,
        createdAt: true,
        role: true,
        tokenVersion: true,
      },
      orderBy: { id: 'asc' },
    });
    // Same accounts (ids, e-mails, creation dates); roles swapped.
    expect(after.map((u) => [u.id, u.email, u.createdAt])).toEqual(
      before.map((u) => [u.id, u.email, u.createdAt]),
    );
    const byId = Object.fromEntries(after.map((u) => [u.id, u]));
    expect(byId[ids.a2].role).toBe('SUPER_ADMIN');
    expect(byId[ids.super].role).toBe('ADMIN');
    expect(await ownerCount()).toBe(1);

    // Both old sessions are ended.
    for (const token of [oldOwnerToken, oldAdminToken]) {
      expect(
        (
          await request(server)
            .get('/orders')
            .set({ Authorization: `Bearer ${token}` })
        ).status,
      ).toBe(401);
    }

    // The transfer is in the audit history.
    expect(
      await prisma.adminActivityLog.count({
        where: {
          action: 'OWNERSHIP_TRANSFERRED',
          actorId: ids.super,
          targetId: String(ids.a2),
        },
      }),
    ).toBe(1);

    // New owner signs in again and has Admin Team.
    const newOwner = await signIn('a2');
    expect(newOwner.user.role).toBe('SUPER_ADMIN');
    for (const route of OWNER_ONLY_GETS) {
      const response = await request(server).get(route).set(auth('a2'));
      expect([route, response.status]).toEqual([route, 200]);
    }
    // Previous owner signs in again as an administrator.
    const previous = await signIn('super');
    expect(previous.user.role).toBe('ADMIN');
    expect(
      (await request(server).get('/admin/team').set(auth('super'))).status,
    ).toBe(403);
    expect(
      (await request(server).get('/orders').set(auth('super'))).status,
    ).toBe(200);
    // The previous owner can no longer transfer ownership.
    expect(
      (
        await request(server)
          .post('/admin/team/transfer-ownership')
          .set(auth('super'))
          .send({
            newOwnerId: ids.super,
            currentPassword: passwords.super,
            confirmation: TRANSFER,
          })
      ).status,
    ).toBe(403);
  });

  it('14. ownership can be transferred back (restores the permanent test owner)', async () => {
    const back = await request(server)
      .post('/admin/team/transfer-ownership')
      .set(auth('a2'))
      .send({
        newOwnerId: ids.super,
        currentPassword: passwords.a2,
        confirmation: TRANSFER,
      });
    expect(back.status).toBe(200);
    const owner = await signIn('super');
    expect(owner.user.role).toBe('SUPER_ADMIN');
    const a2 = await signIn('a2');
    expect(a2.user.role).toBe('ADMIN');
    expect(await ownerCount()).toBe(1);
  });

  it('15. sensitive actions are recorded in the audit log (owner only)', async () => {
    for (const action of [
      'INVITATION_CREATED',
      'INVITATION_ACCEPTED',
      'ADMIN_SUSPENDED',
      'ADMIN_REACTIVATED',
      'TEAM_MEMBER_ACCESS_REMOVED',
      'OWNERSHIP_TRANSFERRED',
    ]) {
      expect([
        action,
        await prisma.adminActivityLog.count({ where: { action } }),
      ]).not.toEqual([action, 0]);
    }
    const failed = await prisma.loginEvent.count({
      where: { email: emails.a6, success: false, reason: 'suspended' },
    });
    expect(failed).toBe(1);

    const logs = await request(server)
      .get('/admin/audit-logs?action=OWNERSHIP_TRANSFERRED&limit=50')
      .set(auth('super'));
    expect(logs.status).toBe(200);
    const entries = (logs.body as { items: { action: string }[] }).items;
    expect(entries.length).toBeGreaterThanOrEqual(2);
    expect(entries.every((e) => e.action === 'OWNERSHIP_TRANSFERRED')).toBe(
      true,
    );
  });

  it('16. login history and audit filters leak no secrets', async () => {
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
    expect(
      (
        await request(server)
          .get('/admin/audit-logs?from=2026-12-09&to=2026-12-01')
          .set(auth('super'))
      ).status,
    ).toBe(400);
  });

  it('17. audit history cannot be edited or deleted through the API', async () => {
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

  it('18. the dashboard reports real database figures', async () => {
    const overview = (
      await request(server).get('/admin/overview?days=7').set(auth('super'))
    ).body as {
      orders: { total: number } | null;
      products: { active: number } | null;
      team: unknown;
      activity: unknown;
    };
    expect(overview.orders?.total).toBe(await prisma.order.count());
    expect(overview.products?.active).toBe(
      await prisma.product.count({ where: { isActive: true } }),
    );
    expect(overview.team).not.toBeNull();
    expect(overview.activity).not.toBeNull();
  });
});
