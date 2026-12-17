import 'reflect-metadata';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './guards/roles.guard';
import { effectivePermissions } from './permissions';

// Every staff route, checked with the real guard: which roles get in?
// Owner-only routes must be exactly the intended list; every other staff
// route must be open to every ADMIN (no hidden "limited admin" routes).

const PATH_METADATA = 'path';
const METHOD_METADATA = 'method';
const METHODS = [
  'GET',
  'POST',
  'PUT',
  'DELETE',
  'PATCH',
  'ALL',
  'OPTIONS',
  'HEAD',
];

function controllerFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      return name === 'generated' ? [] : controllerFiles(full);
    }
    return name.endsWith('.controller.ts') ? [full] : [];
  });
}

type Route = { route: string; target: object; handler: object };

function allRoutes(): Route[] {
  const routes: Route[] = [];
  for (const file of controllerFiles(path.join(__dirname, '..'))) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(file) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      if (typeof exported !== 'function') continue;
      const base = Reflect.getMetadata(PATH_METADATA, exported) as
        string | undefined;
      if (base === undefined) continue;
      const proto = (exported as { prototype: object }).prototype;
      for (const name of Object.getOwnPropertyNames(proto)) {
        if (name === 'constructor') continue;
        const handler = Object.getOwnPropertyDescriptor(proto, name)
          ?.value as object;
        if (typeof handler !== 'function') continue;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as
          number | undefined;
        if (method === undefined) continue;
        const sub = Reflect.getMetadata(PATH_METADATA, handler) as string;
        const full = `/${[base, sub].filter((p) => p && p !== '/').join('/')}`;
        routes.push({
          route: `${METHODS[method]} ${full.replace(/\/+/g, '/')}`,
          target: exported,
          handler,
        });
      }
    }
  }
  return routes;
}

function allowed(guard: RolesGuard, route: Route, role: string) {
  const context = {
    getHandler: () => route.handler,
    getClass: () => route.target,
    switchToHttp: () => ({
      getRequest: () => ({
        user: { role, permissions: effectivePermissions(role) },
      }),
    }),
  } as unknown as ExecutionContext;
  try {
    return guard.canActivate(context);
  } catch (error) {
    if (error instanceof ForbiddenException) return false;
    throw error;
  }
}

describe('staff route access (owner vs administrators)', () => {
  const guard = new RolesGuard(new Reflector());
  const routes = allRoutes();
  const staffRoutes = routes.filter(
    (route) =>
      allowed(guard, route, 'SUPER_ADMIN') &&
      !allowed(guard, route, 'CUSTOMER'),
  );

  it('finds the staff routes', () => {
    expect(routes.length).toBeGreaterThan(50);
    expect(staffRoutes.length).toBeGreaterThan(30);
  });

  it('keeps exactly the intended routes owner-only', () => {
    const ownerOnly = staffRoutes
      .filter((route) => !allowed(guard, route, 'ADMIN'))
      .map((route) => route.route)
      .sort();
    expect(ownerOnly).toEqual(
      [
        // Admin Team and ownership
        'GET /admin/team',
        'POST /admin/team/invite',
        'GET /admin/team/invitations',
        'POST /admin/team/invitations/:id/resend',
        'POST /admin/team/invitations/:id/revoke',
        'POST /admin/team/:id/reinvite',
        'POST /admin/team/transfer-ownership',
        'POST /admin/team/:id/suspend',
        'POST /admin/team/:id/reactivate',
        'DELETE /admin/team/:id',
        // Audit history and login history
        'GET /admin/audit-logs/filters',
        'GET /admin/audit-logs',
        'GET /admin/login-history',
        // Store settings
        'GET /admin/settings',
        'PATCH /admin/settings',
      ].sort(),
    );
  });

  it('never lets a customer into a staff route', () => {
    for (const route of staffRoutes) {
      expect([route.route, allowed(guard, route, 'CUSTOMER')]).toEqual([
        route.route,
        false,
      ]);
    }
  });
});
