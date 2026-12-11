/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return --
   Integration test over HTTP: response bodies are untyped JSON (any). */
// STEP C INTEGRATION TESTS (inventory, categories, reports, store settings).
// Run only through `npm run local:test:db` (isolated maad_local_test database).
//
// Staff accounts are created directly in the test database and given signed
// tokens (the same payload the login endpoint issues), so this suite does not
// depend on login rate limits. The JWT guard still re-loads every account
// from PostgreSQL on each request, so role/permission checks are real.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app-setup';
import { GRANTABLE_PERMISSIONS } from '../../src/auth/permissions';
import { Prisma } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';

if (
  process.env.RUN_DB_TESTS !== '1' ||
  new URL(process.env.DATABASE_URL ?? 'postgres://x/none').pathname !==
    '/maad_local_test'
) {
  throw new Error('Step C tests must run through `npm run local:test:db`.');
}

const run = randomBytes(4).toString('hex');
// Same address rbac.db-spec bootstraps, so the two suites share one account.
const SUPER_EMAIL = 'super-admin@maad-test.invalid';

// API responses are untyped JSON; this suite reads them field by field.
type Json = Record<string, any>;

describe('Step C store operations (maad_local_test)', () => {
  let app: INestApplication;
  let server: App;
  let prisma: PrismaService;
  let jwt: JwtService;
  const tokens: Record<string, string> = {};
  const ids: Record<string, number> = {};
  let productId: number;
  let formulaProductId: number;
  let savedCategories: Json[] = [];
  let savedSettings: Json | null = null;

  const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
  const get = (url: string, who?: string) =>
    who ? request(server).get(url).set(as(who)) : request(server).get(url);
  const send = (
    method: 'post' | 'patch',
    url: string,
    who: string | undefined,
    body: object,
  ) => {
    const req = request(server)[method](url);
    return (who ? req.set(as(who)) : req).send(body);
  };

  async function signFor(who: string, userId: number) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    tokens[who] = await jwt.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
      tv: user.tokenVersion,
    });
    ids[who] = user.id;
  }

  async function staff(
    who: string,
    role: Prisma.UserCreateInput['role'],
    permissions: string[] = [],
  ) {
    const user = await prisma.user.create({
      data: {
        name: `StepC ${who}`,
        email: `stepc-${who}-${run}@maad-test.invalid`,
        // Not a usable bcrypt hash: these accounts can never log in with a
        // password; they only use the signed test token.
        passwordHash: 'not-a-login-hash',
        role,
        permissions,
      },
    });
    await signFor(who, user.id);
  }

  const stockOf = async (id: number) =>
    (await prisma.product.findUniqueOrThrow({ where: { id } })).stock;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer() as App;
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService, { strict: false });

    // Super Admin: reuse the one account the database allows. If none exists
    // yet (fresh test database), assign it through the backend-only script.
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
    await signFor('super', superAdmin.id);

    // ADMIN has only dashboard.view by default; this one was granted every
    // grantable module explicitly by the owner.
    await staff('admin', 'ADMIN', [...GRANTABLE_PERMISSIONS]);
    // An ADMIN with no extra grants: dashboard only.
    await staff('plainAdmin', 'ADMIN');
    await staff('pm', 'PRODUCT_MANAGER');
    await staff('om', 'ORDER_MANAGER');
    await staff('mm', 'MARKETING_MANAGER');
    await staff('rm', 'REPORTS_MANAGER');
    // Reports without finance: an order manager granted only reports.view.
    await staff('reportsOnly', 'ORDER_MANAGER', ['reports.view']);
    // A team member who tried to hold settings.manage: it is never effective.
    await staff('sneaky', 'ADMIN', ['settings.manage']);
    await staff('suspended', 'PRODUCT_MANAGER');
    await prisma.user.update({
      where: { id: ids.suspended },
      data: { isActive: false },
    });
    await staff('customer', 'CUSTOMER');

    const product = await prisma.product.create({
      data: {
        name: `StepC Inventory Saree ${run}`,
        description: 'Step C integration test product',
        price: '999.00',
        category: 'Sarees',
        stock: 10,
      },
    });
    productId = product.id;
    const formula = await prisma.product.create({
      data: {
        name: `=HYPERLINK("x") ${run}`,
        description: 'CSV formula-injection fixture',
        price: '100.00',
        category: 'Dresses',
        stock: 5,
      },
    });
    formulaProductId = formula.id;

    savedCategories = await prisma.category.findMany();
    savedSettings = await prisma.storeSettings.findUnique({ where: { id: 1 } });
  });

  afterAll(async () => {
    // Put shared rows back exactly as they were, so other suites and later
    // runs see the original categories and store settings.
    try {
      for (const c of savedCategories) {
        await prisma.category.update({
          where: { id: c.id as number },
          data: {
            displayName: c.displayName,
            teluguName: c.teluguName,
            description: c.description,
            imageUrl: c.imageUrl,
            imagePublicId: c.imagePublicId,
            displayOrder: c.displayOrder,
            isActive: c.isActive,
          },
        });
      }
      if (savedSettings) {
        // Restore every editable column; id and timestamps are left alone.
        const s = savedSettings;
        await prisma.storeSettings.update({
          where: { id: 1 },
          data: {
            storeName: s.storeName,
            storeDescription: s.storeDescription,
            logoUrl: s.logoUrl,
            contactEmail: s.contactEmail,
            contactPhone: s.contactPhone,
            addressLine1: s.addressLine1,
            addressLine2: s.addressLine2,
            city: s.city,
            state: s.state,
            pinCode: s.pinCode,
            country: s.country,
            businessHours: s.businessHours ?? Prisma.DbNull,
            temporarilyClosed: s.temporarilyClosed,
            closureMessage: s.closureMessage,
            acceptingOrders: s.acceptingOrders,
            ordersPausedMessage: s.ordersPausedMessage,
            updatedById: s.updatedById,
          },
        });
      }
    } finally {
      await app.close();
    }
  });

  // ------------------------------------------------------------------
  describe('migration', () => {
    it('created the tables, seeded the four existing categories and one settings row', async () => {
      const categories = await prisma.category.findMany({
        orderBy: { displayOrder: 'asc' },
      });
      expect(categories.map((c) => [c.name, c.slug])).toEqual(
        expect.arrayContaining([
          ['Dresses', 'dresses'],
          ['Sarees', 'sarees'],
          ['Kids Wear', 'kids-wear'],
          ['Customised', 'customised-dresses'],
        ]),
      );
      expect(categories).toHaveLength(4);
      expect(await prisma.storeSettings.count()).toBe(1);
      // Existing products received the default threshold.
      expect(
        await prisma.product.count({ where: { lowStockThreshold: { lt: 0 } } }),
      ).toBe(0);
    });

    it('database constraints reject impossible rows', async () => {
      // A movement whose numbers do not add up.
      await expect(
        prisma.stockMovement.create({
          data: {
            productId,
            type: 'ADJUSTMENT',
            quantityChange: 3,
            previousStock: 10,
            resultingStock: 99,
          },
        }),
      ).rejects.toThrow();
      // Negative stock in history, a zero change, a second settings row and
      // a negative threshold.
      await expect(
        prisma.stockMovement.create({
          data: {
            productId,
            type: 'STOCK_OUT',
            quantityChange: -11,
            previousStock: 10,
            resultingStock: -1,
          },
        }),
      ).rejects.toThrow();
      await expect(
        prisma.stockMovement.create({
          data: {
            productId,
            type: 'ADJUSTMENT',
            quantityChange: 0,
            previousStock: 10,
            resultingStock: 10,
          },
        }),
      ).rejects.toThrow();
      await expect(
        prisma.storeSettings.create({ data: { id: 2 } }),
      ).rejects.toThrow();
      await expect(
        prisma.product.update({
          where: { id: productId },
          data: { lowStockThreshold: -1 },
        }),
      ).rejects.toThrow();
      expect(await prisma.stockMovement.count({ where: { productId } })).toBe(
        0,
      );
    });
  });

  // ------------------------------------------------------------------
  describe('authorization (enforced by the API, not the UI)', () => {
    const routes = {
      inventory: () => `/admin/inventory`,
      inventorySummary: () => `/admin/inventory/summary`,
      inventoryProduct: () => `/admin/inventory/${productId}`,
      movements: () => `/admin/inventory/${productId}/movements`,
      categories: () => `/admin/categories`,
      reports: () => `/admin/reports/overview`,
      reportsCsv: () => `/admin/reports/export?dataset=summary`,
      settings: () => `/admin/settings`,
    };
    const status = async (route: keyof typeof routes, who?: string) =>
      (await get(routes[route](), who)).status;

    it('anonymous callers get 401 and customers get 403 everywhere', async () => {
      for (const route of Object.keys(routes) as (keyof typeof routes)[]) {
        expect([route, await status(route)]).toEqual([route, 401]);
        expect([route, await status(route, 'customer')]).toEqual([route, 403]);
        expect([route, await status(route, 'suspended')]).toEqual([route, 401]);
      }
      expect(
        (
          await send(
            'post',
            `/admin/inventory/${productId}/adjustments`,
            undefined,
            {
              type: 'STOCK_IN',
              quantity: 1,
              reason: 'anon',
            },
          )
        ).status,
      ).toBe(401);
      expect(
        (await send('patch', '/admin/settings', 'customer', { storeName: 'x' }))
          .status,
      ).toBe(403);
    });

    it('each module requires its own permission', async () => {
      const matrix: Array<[string, keyof typeof routes, number]> = [
        // inventory.manage
        ['pm', 'inventory', 200],
        ['pm', 'inventorySummary', 200],
        ['pm', 'movements', 200],
        ['admin', 'inventory', 200],
        ['plainAdmin', 'inventory', 403],
        ['plainAdmin', 'inventorySummary', 403],
        ['om', 'inventory', 403],
        ['mm', 'inventory', 403],
        ['rm', 'inventorySummary', 403],
        // products.manage
        ['pm', 'categories', 200],
        ['admin', 'categories', 200],
        ['plainAdmin', 'categories', 403],
        ['om', 'categories', 403],
        ['rm', 'categories', 403],
        // reports.view
        ['rm', 'reports', 200],
        ['rm', 'reportsCsv', 200],
        ['reportsOnly', 'reports', 200],
        ['admin', 'reports', 200],
        ['plainAdmin', 'reports', 403],
        ['plainAdmin', 'reportsCsv', 403],
        ['pm', 'reports', 403],
        ['om', 'reports', 403],
        ['mm', 'reportsCsv', 403],
        // settings.manage - Super Admin only
        ['super', 'settings', 200],
        ['admin', 'settings', 403],
        ['plainAdmin', 'settings', 403],
        ['sneaky', 'settings', 403],
        ['pm', 'settings', 403],
        ['rm', 'settings', 403],
      ];
      for (const [who, route, expected] of matrix) {
        expect([who, route, await status(route, who)]).toEqual([
          who,
          route,
          expected,
        ]);
      }
      // Writes follow the same rules.
      expect(
        (
          await send('patch', '/admin/settings', 'admin', {
            storeName: 'Hijack',
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await send(
            'post',
            `/admin/inventory/${productId}/adjustments`,
            'om',
            {
              type: 'STOCK_IN',
              quantity: 1,
              reason: 'not allowed',
            },
          )
        ).status,
      ).toBe(403);
      expect(
        (await send('patch', '/admin/categories/1', 'om', { description: 'x' }))
          .status,
      ).toBe(403);
      expect(await stockOf(productId)).toBe(10);
    });
  });

  // ------------------------------------------------------------------
  describe('inventory', () => {
    const adjust = (who: string, body: object, id = productId) =>
      send('post', `/admin/inventory/${id}/adjustments`, who, body);

    it('adds stock, writes history and an audit entry in one transaction', async () => {
      const response = await adjust('pm', {
        type: 'STOCK_IN',
        quantity: 5,
        reason: 'New delivery from weaver',
        expectedStock: 10,
      });
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ productId, stock: 15 });
      expect(await stockOf(productId)).toBe(15);

      const movement = await prisma.stockMovement.findFirstOrThrow({
        where: { productId },
        orderBy: { id: 'desc' },
      });
      expect(movement).toMatchObject({
        type: 'STOCK_IN',
        quantityChange: 5,
        previousStock: 10,
        resultingStock: 15,
        reason: 'New delivery from weaver',
        actorId: ids.pm,
      });
      const audit = await prisma.adminActivityLog.findFirstOrThrow({
        where: { actorId: ids.pm, targetId: String(productId) },
        orderBy: { id: 'desc' },
      });
      expect(audit.action).toBe('INVENTORY_STOCK_IN');
    });

    it('refuses impossible or stale adjustments and leaves stock untouched', async () => {
      const before = await prisma.stockMovement.count({ where: { productId } });
      const cases: Array<[object, number]> = [
        [{ type: 'STOCK_OUT', quantity: 16, reason: 'Too many' }, 400],
        [{ type: 'STOCK_IN', quantity: 0, reason: 'Zero' }, 400],
        [{ type: 'ADJUSTMENT', quantity: 15, reason: 'Same value' }, 400],
        [
          { type: 'STOCK_IN', quantity: 1, reason: 'Stale', expectedStock: 10 },
          409,
        ],
        [{ type: 'STOCK_IN', quantity: 1, reason: 'x' }, 400],
        [{ type: 'ORDER_PLACED', quantity: 1, reason: 'Fake order' }, 400],
        [{ type: 'STOCK_IN', quantity: -3, reason: 'Negative' }, 400],
        [{ type: 'STOCK_IN', quantity: 1.5, reason: 'Fraction' }, 400],
        [{ type: 'STOCK_IN', quantity: 1, reason: 'Extra', actorId: 1 }, 400],
        [{ type: 'STOCK_IN', quantity: 1, reason: 'Extra', stock: 999 }, 400],
      ];
      for (const [body, expected] of cases) {
        const response = await adjust('pm', body);
        expect([body, response.status]).toEqual([body, expected]);
      }
      const outOfRange = await adjust('pm', {
        type: 'STOCK_OUT',
        quantity: 16,
        reason: 'Too many',
      });
      expect(JSON.stringify(outOfRange.body)).toMatch(/only 15 in stock/);
      expect(
        (
          await adjust(
            'pm',
            { type: 'STOCK_IN', quantity: 1, reason: 'Missing' },
            99999999,
          )
        ).status,
      ).toBe(404);
      expect(await stockOf(productId)).toBe(15);
      expect(await prisma.stockMovement.count({ where: { productId } })).toBe(
        before,
      );
    });

    it('sets an exact count and keeps a consistent chain under concurrent removals', async () => {
      const set = await adjust('pm', {
        type: 'ADJUSTMENT',
        quantity: 10,
        reason: 'Physical count',
      });
      expect(set.status).toBe(201);
      expect(set.body.movement).toMatchObject({
        quantityChange: -5,
        resultingStock: 10,
      });

      // 8 parallel removals of 2 units from 10: exactly 5 can succeed.
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          adjust(i % 2 ? 'pm' : 'admin', {
            type: 'STOCK_OUT',
            quantity: 2,
            reason: `Damaged batch ${i}`,
          }),
        ),
      );
      const codes = results.map((r) => r.status).sort();
      expect(codes.filter((c) => c === 201)).toHaveLength(5);
      expect(codes.filter((c) => c === 400)).toHaveLength(3);
      expect(await stockOf(productId)).toBe(0);

      // Every movement starts where the previous one ended.
      const chain = await prisma.stockMovement.findMany({
        where: { productId },
        orderBy: { id: 'asc' },
      });
      for (let i = 1; i < chain.length; i++) {
        expect(chain[i].previousStock).toBe(chain[i - 1].resultingStock);
      }
      expect(chain[chain.length - 1].resultingStock).toBe(0);
    });

    it('reports status by the per-product threshold and filters the list', async () => {
      const restock = await adjust('pm', {
        type: 'STOCK_IN',
        quantity: 4,
        reason: 'Restock',
      });
      expect(restock.status).toBe(201);

      let detail = await get(`/admin/inventory/${productId}`, 'pm');
      expect(detail.body).toMatchObject({
        stock: 4,
        lowStockThreshold: 5,
        status: 'low_stock',
      });

      const threshold = await send(
        'patch',
        `/admin/inventory/${productId}/threshold`,
        'pm',
        { lowStockThreshold: 2 },
      );
      expect(threshold.status).toBe(200);
      detail = await get(`/admin/inventory/${productId}`, 'pm');
      expect(detail.body.status).toBe('in_stock');
      expect(
        (
          await send('patch', `/admin/inventory/${productId}/threshold`, 'pm', {
            lowStockThreshold: -1,
          })
        ).status,
      ).toBe(400);
      expect(
        await prisma.adminActivityLog.count({
          where: {
            action: 'INVENTORY_THRESHOLD_UPDATED',
            targetId: String(productId),
          },
        }),
      ).toBe(1);

      const list = await get(
        `/admin/inventory?search=${run}&category=Sarees&status=in_stock&sort=stock_desc`,
        'pm',
      );
      expect(list.status).toBe(200);
      expect(list.body.items.map((p: Json) => p.id)).toEqual([productId]);
      expect(list.body.items[0]).toMatchObject({
        status: 'in_stock',
        lastMovementAt: expect.any(String),
      });
      // Inactive products only show when asked for. (The fixture is switched
      // off only for this check: other suites compare active and total counts.)
      await prisma.product.update({
        where: { id: formulaProductId },
        data: { isActive: false },
      });
      try {
        const inactive = await get(
          `/admin/inventory?search=${run}&active=inactive`,
          'pm',
        );
        expect(inactive.body.items.map((p: Json) => p.id)).toEqual([
          formulaProductId,
        ]);
        const active = await get(
          `/admin/inventory?search=${run}&active=active`,
          'pm',
        );
        expect(active.body.items.map((p: Json) => p.id)).toEqual([productId]);
      } finally {
        await prisma.product.update({
          where: { id: formulaProductId },
          data: { isActive: true },
        });
      }
      expect((await get('/admin/inventory?category=Shoes', 'pm')).status).toBe(
        400,
      );
      expect((await get('/admin/inventory?status=maybe', 'pm')).status).toBe(
        400,
      );

      const movements = await get(
        `/admin/inventory/${productId}/movements?type=STOCK_OUT&limit=3`,
        'pm',
      );
      expect(movements.status).toBe(200);
      expect(movements.body.items).toHaveLength(3);
      expect(movements.body.total).toBe(5);
      expect(movements.body.items[0].actor).toMatchObject({
        id: expect.any(Number),
      });
      expect(JSON.stringify(movements.body)).not.toMatch(
        /passwordHash|tokenVersion/,
      );

      const summary = await get('/admin/inventory/summary', 'pm');
      expect(summary.body).toMatchObject({
        activeProducts: expect.any(Number),
        totalUnits: expect.any(Number),
      });
    });

    it('records ORDER_PLACED and ORDER_CANCELLED history for customer orders', async () => {
      const placed = await send('post', '/orders', 'customer', {
        customer: {
          name: 'StepC Customer',
          email: `stepc-customer-${run}@maad-test.invalid`,
          phone: '+91 9876543210',
          address: '1 Test Lane',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500001',
        },
        items: [{ id: productId, quantity: 3, size: 'M' }],
        paymentMethod: 'COD',
      });
      expect(placed.status).toBe(201);
      expect(await stockOf(productId)).toBe(1);
      const orderId = placed.body.id as number;

      const orderMovement = await prisma.stockMovement.findFirstOrThrow({
        where: { productId, orderId },
      });
      expect(orderMovement).toMatchObject({
        type: 'ORDER_PLACED',
        quantityChange: -3,
        previousStock: 4,
        resultingStock: 1,
        actorId: null,
      });

      const cancel = await request(server)
        .patch(`/orders/my-orders/${orderId}/cancel`)
        .set(as('customer'));
      expect(cancel.status).toBe(200);
      expect(await stockOf(productId)).toBe(4);
      const restored = await prisma.stockMovement.findFirstOrThrow({
        where: { productId, orderId, type: 'ORDER_CANCELLED' },
      });
      expect(restored).toMatchObject({
        quantityChange: 3,
        previousStock: 1,
        resultingStock: 4,
      });

      // A failed order (more than in stock) writes no history.
      const before = await prisma.stockMovement.count({ where: { productId } });
      const failed = await send('post', '/orders', 'customer', {
        customer: {
          name: 'StepC Customer',
          email: `stepc-customer-${run}@maad-test.invalid`,
          phone: '+91 9876543210',
          address: '1 Test Lane',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500001',
        },
        items: [{ id: productId, quantity: 50, size: 'M' }],
        paymentMethod: 'COD',
      });
      expect(failed.status).toBeGreaterThanOrEqual(400);
      expect(await stockOf(productId)).toBe(4);
      expect(await prisma.stockMovement.count({ where: { productId } })).toBe(
        before,
      );
    });
  });

  // ------------------------------------------------------------------
  describe('product edits cannot change stock (stock API hardening)', () => {
    const IMAGE = 'https://res.cloudinary.com/demo/image/upload/sample.jpg';
    const edit = (overrides: object = {}) => ({
      name: `StepC Inventory Saree ${run}`,
      description: 'Edited through PATCH /products/:id',
      price: 1099.5,
      category: 'Sarees',
      status: 'Active',
      ...overrides,
    });
    const historyCount = () =>
      prisma.stockMovement.count({ where: { productId } });
    const auditCount = () =>
      prisma.adminActivityLog.count({
        where: {
          targetId: String(productId),
          action: { startsWith: 'INVENTORY_' },
        },
      });

    it('rejects a direct HTTP PATCH containing stock with 400 and changes nothing', async () => {
      const stockBefore = await stockOf(productId);
      const [movesBefore, auditsBefore] = [
        await historyCount(),
        await auditCount(),
      ];
      const before = await prisma.product.findUniqueOrThrow({
        where: { id: productId },
      });

      for (const stock of [999, 0, stockBefore, null, '5', -1]) {
        for (const who of ['super', 'admin', 'pm']) {
          const response = await send(
            'patch',
            `/products/${productId}`,
            who,
            edit({ stock }),
          );
          expect([who, stock, response.status]).toEqual([who, stock, 400]);
          expect(JSON.stringify(response.body)).toContain(
            'Use the inventory stock adjustment',
          );
        }
      }

      const after = await prisma.product.findUniqueOrThrow({
        where: { id: productId },
      });
      expect(after.stock).toBe(stockBefore);
      expect(after.name).toBe(before.name);
      expect(after.price.toString()).toBe(before.price.toString());
      expect(await historyCount()).toBe(movesBefore);
      expect(await auditCount()).toBe(auditsBefore);
    });

    it('still refuses unauthorized callers before validation', async () => {
      expect(
        (
          await send(
            'patch',
            `/products/${productId}`,
            undefined,
            edit({ stock: 1 }),
          )
        ).status,
      ).toBe(401);
      expect(
        (
          await send(
            'patch',
            `/products/${productId}`,
            'customer',
            edit({ stock: 1 }),
          )
        ).status,
      ).toBe(403);
      expect(
        (await send('patch', `/products/${productId}`, 'om', edit())).status,
      ).toBe(403);
      expect(
        (await send('patch', `/products/${productId}`, 'rm', edit())).status,
      ).toBe(403);
    });

    it('accepts edits without stock and keeps the live stock', async () => {
      // An inventory change, then a product edit from a form that still
      // showed the old stock: the edit must not touch stock.
      const adjusted = await send(
        'post',
        `/admin/inventory/${productId}/adjustments`,
        'pm',
        {
          type: 'STOCK_IN',
          quantity: 3,
          reason: 'Delivery before a product edit',
        },
      );
      expect(adjusted.status).toBe(201);
      const live = adjusted.body.stock as number;

      const response = await send(
        'patch',
        `/products/${productId}`,
        'pm',
        edit({
          description: `Hardening check ${run}`,
          price: 1199,
          status: 'Draft',
          images: [{ url: IMAGE }],
        }),
      );
      expect(response.status).toBe(200);
      const stored = await prisma.product.findUniqueOrThrow({
        where: { id: productId },
        include: { images: true },
      });
      expect(stored).toMatchObject({
        description: `Hardening check ${run}`,
        isActive: false,
        stock: live,
      });
      expect(stored.price.toString()).toBe('1199');
      expect(stored.images.map((i) => i.url)).toEqual([IMAGE]);

      // Put the fixture back to active for the remaining tests.
      expect(
        (
          await send(
            'patch',
            `/products/${productId}`,
            'pm',
            edit({ status: 'Active' }),
          )
        ).status,
      ).toBe(200);
      expect(await stockOf(productId)).toBe(live);
    });

    it('product creation still sets the opening stock', async () => {
      const created = await send('post', '/products', 'pm', {
        ...edit({ name: `StepC Opening Stock ${run}` }),
        stock: 12,
        images: [{ url: IMAGE }],
      });
      expect(created.status).toBe(201);
      expect(await stockOf(created.body.id as number)).toBe(12);
      const negative = await send('post', '/products', 'pm', {
        ...edit({ name: `StepC Negative ${run}` }),
        stock: -1,
        images: [{ url: IMAGE }],
      });
      expect(negative.status).toBe(400);
    });
  });

  describe('categories', () => {
    const sarees = () => savedCategories.find((c) => c.name === 'Sarees')!;
    const dresses = () => savedCategories.find((c) => c.name === 'Dresses')!;

    it('lists the four categories with live product counts', async () => {
      const response = await get('/admin/categories?sort=order', 'pm');
      expect(response.status).toBe(200);
      expect(response.body.items).toHaveLength(4);
      const row = response.body.items.find((c: Json) => c.name === 'Sarees');
      const [total, active] = await Promise.all([
        prisma.product.count({ where: { category: 'Sarees' } }),
        prisma.product.count({ where: { category: 'Sarees', isActive: true } }),
      ]);
      expect(row).toMatchObject({
        productCount: total,
        activeProductCount: active,
      });
      expect(
        (await get('/admin/categories?status=archived', 'pm')).status,
      ).toBe(400);
    });

    it('updates Telugu name and description, audited, and refuses fixed fields', async () => {
      const id = sarees().id as number;
      const update = await send('patch', `/admin/categories/${id}`, 'pm', {
        teluguName: 'చీరలు',
        description: `Handloom sarees ${run}`,
      });
      expect(update.status).toBe(200);
      expect(update.body).toMatchObject({
        name: 'Sarees',
        slug: 'sarees',
        teluguName: 'చీరలు',
        description: `Handloom sarees ${run}`,
      });
      const audit = await prisma.adminActivityLog.findFirstOrThrow({
        where: {
          actorId: ids.pm,
          action: 'CATEGORY_UPDATED',
          targetId: String(id),
        },
        orderBy: { id: 'desc' },
      });
      expect(JSON.stringify(audit.details)).toContain(run);

      for (const body of [
        { name: 'Shoes' },
        { slug: 'shoes' },
        { teluguName: 'Sarees' },
        { displayOrder: -1 },
        { isActive: null },
        { imageUrl: 'javascript:alert(1)' },
      ]) {
        const response = await send(
          'patch',
          `/admin/categories/${id}`,
          'pm',
          body,
        );
        expect([body, response.status]).toEqual([body, 400]);
      }
      const duplicate = await send('patch', `/admin/categories/${id}`, 'pm', {
        displayName: String(dresses().displayName).toUpperCase(),
      });
      expect(duplicate.status).toBe(409);
      expect(
        (
          await send('patch', '/admin/categories/99999', 'pm', {
            description: 'x',
          })
        ).status,
      ).toBe(404);
      const stored = await prisma.category.findUniqueOrThrow({ where: { id } });
      expect(stored.name).toBe('Sarees');
      expect(stored.slug).toBe('sarees');
    });

    it('deactivation hides a category from the storefront but keeps its products', async () => {
      const id = sarees().id as number;
      const productsBefore = await prisma.product.count({
        where: { category: 'Sarees' },
      });
      const off = await send('patch', `/admin/categories/${id}`, 'pm', {
        isActive: false,
      });
      expect(off.status).toBe(200);
      expect(
        await prisma.adminActivityLog.count({
          where: {
            action: 'CATEGORY_DEACTIVATED',
            targetId: String(id),
            actorId: ids.pm,
          },
        }),
      ).toBeGreaterThanOrEqual(1);

      const publicList = await get('/categories');
      expect(publicList.status).toBe(200);
      const slugs = (publicList.body as Json[]).map((c) => c.slug);
      expect(slugs).not.toContain('sarees');
      expect(JSON.stringify(publicList.body)).not.toMatch(
        /imagePublicId|createdAt/,
      );
      // Product data is untouched, but a hidden category's products are off
      // the storefront (pre-commit hardening): the public page answers 404.
      expect(
        await prisma.product.count({ where: { category: 'Sarees' } }),
      ).toBe(productsBefore);
      expect((await get(`/products/${productId}`)).status).toBe(404);

      expect(
        (
          await send('patch', `/admin/categories/${id}`, 'pm', {
            isActive: true,
          })
        ).status,
      ).toBe(200);
      expect(
        ((await get('/categories')).body as Json[]).map((c) => c.slug),
      ).toContain('sarees');
      expect((await get(`/products/${productId}`)).status).toBe(200);
    });
  });

  // ------------------------------------------------------------------
  describe('reports', () => {
    // Fixed past dates (India time). Orders are inserted directly so the
    // exact timestamps around IST midnight can be controlled. Assertions use
    // before/after differences, so earlier runs' fixtures do not matter.
    const RANGE =
      '/admin/reports/overview?range=custom&from=2021-03-10&to=2021-03-11';
    const at = (iso: string) => new Date(iso);

    async function insertOrder(
      status: 'PENDING' | 'DELIVERED' | 'CANCELLED' | 'SHIPPED',
      createdAt: Date,
      amount: string,
      quantity: number,
    ) {
      return prisma.order.create({
        data: {
          orderNumber: `STEPC-${run}-${randomBytes(3).toString('hex')}`,
          userId: ids.customer,
          status,
          totalAmount: amount,
          shippingName: 'Report Fixture',
          shippingPhone: '9876543210',
          shippingEmail: `stepc-report-${run}@maad-test.invalid`,
          address: '1 Test Lane',
          city: 'Hyderabad',
          state: 'Telangana',
          postalCode: '500001',
          createdAt,
          items: {
            create: [{ productId: formulaProductId, quantity, price: amount }],
          },
          payment: { create: { amount, method: 'COD', status: 'PENDING' } },
        },
      });
    }

    const day = (body: Json, date: string) =>
      (body.trend as Json[]).find((row) => row.date === date)!;

    it('aggregates by India date, excludes cancelled value and hides finance without finance.view', async () => {
      const before = (await get(RANGE, 'rm')).body as Json;
      expect(before.range).toMatchObject({
        from: '2021-03-10',
        to: '2021-03-11',
        days: 2,
        timezone: 'Asia/Kolkata',
      });

      // 23:59:59.999 IST on 10 March, and exactly 00:00 IST on 11 March.
      await insertOrder(
        'DELIVERED',
        at('2021-03-10T18:29:59.999Z'),
        '100.00',
        1,
      );
      await insertOrder(
        'CANCELLED',
        at('2021-03-10T18:30:00.000Z'),
        '40.00',
        2,
      );
      await insertOrder('PENDING', at('2021-03-11T10:00:00.000Z'), '60.00', 1);
      // Outside the range on both sides (IST 9 March 23:59 and 12 March 00:00).
      await insertOrder(
        'DELIVERED',
        at('2021-03-09T18:29:59.000Z'),
        '999.00',
        1,
      );
      await insertOrder(
        'DELIVERED',
        at('2021-03-11T18:30:00.000Z'),
        '999.00',
        1,
      );

      const after = (await get(RANGE, 'rm')).body as Json;
      const delta = (pick: (b: Json) => number) => pick(after) - pick(before);

      expect(delta((b) => b.orders.totalOrders)).toBe(3);
      expect(delta((b) => b.orders.completedOrders)).toBe(1);
      expect(delta((b) => b.orders.pendingOrders)).toBe(1);
      expect(delta((b) => b.orders.cancelledOrders)).toBe(1);
      expect(delta((b) => b.orders.codOrders)).toBe(3);
      expect(delta((b) => day(b, '2021-03-10').placed)).toBe(1);
      expect(delta((b) => day(b, '2021-03-11').placed)).toBe(2);
      expect(delta((b) => day(b, '2021-03-11').cancelled)).toBe(1);

      // Money: cancelled orders never count towards order value.
      expect(delta((b) => b.finance.orderValue)).toBeCloseTo(160, 2);
      expect(delta((b) => b.finance.completedValue)).toBeCloseTo(100, 2);
      expect(delta((b) => b.finance.cancelledValue)).toBeCloseTo(40, 2);
      expect(delta((b) => b.finance.pendingCodValue)).toBeCloseTo(160, 2);
      // COD payments stay PENDING: nothing is reported as paid.
      expect(delta((b) => b.finance.recordedPayments)).toBe(0);
      expect(delta((b) => day(b, '2021-03-10').orderValue)).toBeCloseTo(100, 2);

      // Units for the category exclude the cancelled order's 2 units.
      const dressUnits = (b: Json) =>
        (b.categories as Json[]).find((c) => c.category === 'Dresses')!
          .units as number;
      expect(delta(dressUnits)).toBe(2);

      // reports.view without finance.view: same counts, no money anywhere.
      const limited = await get(RANGE, 'reportsOnly');
      expect(limited.status).toBe(200);
      expect(limited.body.finance).toBeNull();
      expect(limited.body.orders.totalOrders).toBe(after.orders.totalOrders);
      const text = JSON.stringify(limited.body);
      expect(text).not.toMatch(
        /orderValue|completedValue|salesValue|pendingCod|recordedPayments|averageOrderValue/,
      );
      // The admin role includes finance.view.
      expect((await get(RANGE, 'admin')).body.finance).not.toBeNull();
    });

    it('validates ranges', async () => {
      for (const query of [
        'range=forever',
        'range=custom&from=2021-03-12&to=2021-03-10',
        'range=custom&from=2019-12-31&to=2020-01-05',
        'range=custom&from=2021-01-01&to=2022-06-01',
        'range=custom&from=2021-02-30&to=2021-03-01',
        'range=custom&from=2021-03-10&to=2999-01-01',
        'range=7d&from=2021-03-10',
      ]) {
        const response = await get(`/admin/reports/overview?${query}`, 'rm');
        expect([query, response.status]).toEqual([query, 400]);
      }
      const week = await get('/admin/reports/overview?range=7d', 'rm');
      expect(week.status).toBe(200);
      expect(week.body.trend).toHaveLength(7);
    });

    it('exports CSV safely, without money columns for reports-only staff', async () => {
      const q = 'range=custom&from=2021-03-10&to=2021-03-11';
      const products = await get(
        `/admin/reports/export?dataset=products&${q}`,
        'rm',
      );
      expect(products.status).toBe(200);
      expect(products.headers['content-type']).toMatch(/text\/csv/);
      expect(products.headers['content-disposition']).toContain(
        'maad-report-products-2021-03-10-to-2021-03-11.csv',
      );
      expect(products.headers['cache-control']).toMatch(/no-store/);
      // Products named "=HYPERLINK(...)" are neutralised for spreadsheets.
      // Every run adds an identical fixture in this fixed range and the
      // export lists the top 10 (ties broken by name), so this run's own row
      // is not always included: check every formula row in the file instead.
      const formulaRows = products.text
        .split(/\r?\n/)
        .filter((line) => line.includes('HYPERLINK'));
      expect(formulaRows.length).toBeGreaterThan(0);
      for (const row of formulaRows) {
        expect(row).toContain(`"'=HYPERLINK(""x"") `);
        expect(row).not.toMatch(/(^|,)"?=/);
      }
      expect(products.text).toContain('Sales value (INR)');

      const limited = await get(
        `/admin/reports/export?dataset=summary&${q}`,
        'reportsOnly',
      );
      expect(limited.status).toBe(200);
      expect(limited.text).not.toMatch(/INR/);
      const full = await get(
        `/admin/reports/export?dataset=summary&${q}`,
        'rm',
      );
      expect(full.text).toMatch(/Order value excl. cancelled \(INR\)/);
      expect(
        (await get(`/admin/reports/export?dataset=customers&${q}`, 'rm'))
          .status,
      ).toBe(400);
    });
  });

  // ------------------------------------------------------------------
  describe('store settings', () => {
    const week = (overrides: Json = {}) => ({
      days: {
        MON: { closed: false, open: '10:00', close: '20:00' },
        TUE: { closed: false, open: '10:00', close: '20:00' },
        WED: { closed: false, open: '10:00', close: '20:00' },
        THU: { closed: false, open: '10:00', close: '20:00' },
        FRI: { closed: false, open: '10:00', close: '20:00' },
        SAT: { closed: false, open: '10:00', close: '21:00' },
        SUN: { closed: true },
        ...overrides,
      },
    });

    it('persists validated changes with an audit entry and exposes only a public subset', async () => {
      const patch = await send('patch', '/admin/settings', 'super', {
        storeName: `MAAD Test Store ${run}`,
        contactEmail: `store-${run}@maad-test.invalid`,
        contactPhone: '+91 90000 00000',
        city: 'Hyderabad',
        pinCode: '500001',
        businessHours: week(),
      });
      expect(patch.status).toBe(200);

      const stored = await prisma.storeSettings.findUniqueOrThrow({
        where: { id: 1 },
      });
      expect(stored).toMatchObject({
        storeName: `MAAD Test Store ${run}`,
        pinCode: '500001',
        updatedById: ids.super,
      });
      expect((stored.businessHours as Json).days.SUN).toEqual({
        closed: true,
        open: null,
        close: null,
      });
      const audit = await prisma.adminActivityLog.findFirstOrThrow({
        where: { actorId: ids.super, action: 'STORE_SETTINGS_UPDATED' },
        orderBy: { id: 'desc' },
      });
      expect(JSON.stringify(audit.details)).toContain(`MAAD Test Store ${run}`);

      // Re-sending the same hours is not a change, although PostgreSQL JSONB
      // returns the stored keys in a different order.
      const audits = () =>
        prisma.adminActivityLog.count({
          where: { action: 'STORE_SETTINGS_UPDATED' },
        });
      const auditsBefore = await audits();
      const again = await send('patch', '/admin/settings', 'super', {
        businessHours: week(),
      });
      expect(again.status).toBe(200);
      expect(await audits()).toBe(auditsBefore);

      const admin = await get('/admin/settings', 'super');
      expect(admin.body.settings.updatedBy).toMatchObject({ id: ids.super });
      expect(JSON.stringify(admin.body)).not.toMatch(
        /passwordHash|tokenVersion/,
      );
      expect(admin.body.policies).toMatchObject({
        paymentMethods: ['COD'],
        deliveryCharge: { configured: false },
      });

      const pub = await get('/settings/public');
      expect(pub.status).toBe(200);
      expect(pub.body.storeName).toBe(`MAAD Test Store ${run}`);
      expect(pub.body).not.toHaveProperty('updatedById');
      expect(pub.body).not.toHaveProperty('updatedBy');
      expect(pub.body.paymentMethods).toEqual(['COD']);
    });

    it('rejects invalid values and fields that are not settings', async () => {
      for (const body of [
        { contactEmail: 'not-an-email' },
        { pinCode: '12345' },
        { contactPhone: 'call us' },
        { acceptingOrders: 'no' },
        { acceptingOrders: null },
        { logoUrl: 'http://evil.example/logo.png' },
        {
          businessHours: week({
            MON: { closed: false, open: '20:00', close: '09:00' },
          }),
        },
        { businessHours: { days: { MON: { closed: true } } } },
        { id: 2 },
        { updatedById: ids.admin },
        { deliveryFee: 50 },
        {},
      ]) {
        const response = await send('patch', '/admin/settings', 'super', body);
        expect([body, response.status]).toEqual([body, 400]);
      }
      const stored = await prisma.storeSettings.findUniqueOrThrow({
        where: { id: 1 },
      });
      expect(stored.updatedById).toBe(ids.super);
      expect(stored.acceptingOrders).toBe(true);
    });

    it('pausing orders blocks checkout until orders are accepted again', async () => {
      const pause = await send('patch', '/admin/settings', 'super', {
        acceptingOrders: false,
        ordersPausedMessage: `Back soon ${run}`,
      });
      expect(pause.status).toBe(200);

      const order = {
        customer: {
          name: 'StepC Customer',
          email: `stepc-customer-${run}@maad-test.invalid`,
          phone: '+91 9876543210',
          address: '1 Test Lane',
          city: 'Hyderabad',
          state: 'Telangana',
          pincode: '500001',
        },
        items: [{ id: productId, quantity: 1, size: 'M' }],
        paymentMethod: 'COD',
      };
      const stockBefore = await stockOf(productId);
      const refused = await send('post', '/orders', 'customer', order);
      expect(refused.status).toBe(409);
      expect(JSON.stringify(refused.body)).toContain(`Back soon ${run}`);
      expect(await stockOf(productId)).toBe(stockBefore);

      const quote = await send('post', '/orders/quote', undefined, {
        items: order.items,
      });
      expect(quote.body).toMatchObject({ acceptingOrders: false });
      expect((await get('/settings/public')).body.acceptingOrders).toBe(false);

      expect(
        (
          await send('patch', '/admin/settings', 'super', {
            acceptingOrders: true,
          })
        ).status,
      ).toBe(200);
      const accepted = await send('post', '/orders', 'customer', order);
      expect(accepted.status).toBe(201);
      expect(await stockOf(productId)).toBe(stockBefore - 1);
    });
  });
});
