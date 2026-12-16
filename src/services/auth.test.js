import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PERMISSIONS, homePathFor } from "../admin/access.js";
import { ApiError, createApiClient } from "./api.js";
import {
  adminEntry,
  authorizeRoute,
  createAuthService,
  fetchWithAuthContext,
  postLoginPath,
} from "./auth.js";

class MemoryStorage {
  constructor(initial = {}) {
    this.values = new Map(
      Object.entries(initial).map(([key, value]) => [key, String(value)]),
    );
  }

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }

  removeItem(key) {
    this.values.delete(key);
  }
}

class MemoryEventTarget {
  constructor() {
    this.listeners = new Map();
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  dispatchEvent(event) {
    for (const listener of this.listeners.get(event.type) ?? []) {
      listener(event);
    }
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createService(
  responses,
  { local = {}, session = {}, now, eventTarget } = {},
) {
  const calls = [];
  const localStorage = new MemoryStorage(local);
  const sessionStorage = new MemoryStorage(session);
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const response = await responses.shift();
    if (response instanceof Error) {
      throw response;
    }
    return response.clone();
  };
  const apiClient = createApiClient({
    baseUrl: "http://127.0.0.1:3000",
    fetchImpl,
  });

  return {
    auth: createAuthService({
      apiClient,
      localStorage,
      sessionStorage,
      ...(now ? { now } : {}),
      ...(eventTarget ? { eventTarget } : {}),
    }),
    calls,
    localStorage,
    sessionStorage,
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

const customerProfile = {
  id: 21,
  name: "Customer Example",
  email: "customer@example.test",
  phone: null,
  role: "CUSTOMER",
};

const adminProfile = {
  id: 4,
  name: "Admin Example",
  email: "admin@example.test",
  phone: null,
  role: "ADMIN",
};

describe("authentication service", () => {
  it("logs in a customer and persists the existing customer keys", async () => {
    const { auth, calls, localStorage, sessionStorage } = createService([
      jsonResponse({ accessToken: "customer-token", user: customerProfile }),
    ]);

    await auth.loginCustomer(
      { email: " CUSTOMER@EXAMPLE.TEST ", password: "Password123" },
      true,
    );

    assert.equal(calls[0].url, "http://127.0.0.1:3000/auth/login");
    assert.deepEqual(JSON.parse(calls[0].options.body), {
      email: "customer@example.test",
      password: "Password123",
    });
    assert.equal(localStorage.getItem("accessToken"), "customer-token");
    assert.equal(
      JSON.parse(localStorage.getItem("user")).role,
      "CUSTOMER",
    );
    assert.equal(sessionStorage.getItem("accessToken"), null);
    assert.equal(auth.isAuthenticated("customer"), true);
  });

  it("logs in an admin without replacing the customer session", async () => {
    const { auth, calls, localStorage } = createService(
      [jsonResponse({ accessToken: "admin-token", user: adminProfile })],
      {
        local: {
          accessToken: "customer-token",
          user: JSON.stringify(customerProfile),
        },
      },
    );

    await auth.loginAdmin({
      email: "admin@example.test",
      password: "AdminPass123",
    });

    assert.equal(calls[0].url, "http://127.0.0.1:3000/auth/admin-login");
    assert.equal(localStorage.getItem("adminAccessToken"), "admin-token");
    assert.equal(localStorage.getItem("adminLoggedIn"), "true");
    assert.equal(localStorage.getItem("accessToken"), "customer-token");
    assert.equal(auth.isAuthenticated("admin"), true);
  });

  it("rejects a non-admin identity from the admin login endpoint", async () => {
    const { auth, localStorage } = createService([
      jsonResponse({ accessToken: "wrong-role-token", user: customerProfile }),
    ]);

    await assert.rejects(
      auth.loginAdmin({ email: "customer@example.test", password: "Pass123" }),
      /valid administrator session/,
    );
    assert.equal(localStorage.getItem("adminAccessToken"), null);
  });

  it("reports invalid customer credentials without persisting a token", async () => {
    const { auth, localStorage } = createService([
      jsonResponse(
        { statusCode: 401, message: "Invalid email or password" },
        401,
      ),
    ]);

    await assert.rejects(
      auth.loginCustomer({
        email: "customer@example.test",
        password: "wrong-password",
      }),
      (error) =>
        error instanceof ApiError &&
        error.status === 401 &&
        error.serverMessage === "Invalid email or password",
    );
    assert.equal(localStorage.getItem("accessToken"), null);
  });

  it("registers a customer without creating an authenticated session", async () => {
    const { auth, calls, localStorage } = createService([
      jsonResponse({
        message: "Customer registered successfully",
        user: customerProfile,
      }),
    ]);

    const result = await auth.registerCustomer({
      name: " Customer Example ",
      email: " CUSTOMER@EXAMPLE.TEST ",
      phone: " 1234567890 ",
      password: "Password123",
      confirmPassword: "Password123",
    });

    assert.equal(calls[0].url, "http://127.0.0.1:3000/auth/register");
    assert.deepEqual(JSON.parse(calls[0].options.body), {
      name: "Customer Example",
      email: "customer@example.test",
      phone: "1234567890",
      password: "Password123",
    });
    assert.equal(result.message, "Customer registered successfully");
    assert.equal(localStorage.getItem("accessToken"), null);
  });

  it("preserves the backend conflict message for an existing account", async () => {
    const { auth, localStorage } = createService([
      jsonResponse(
        { statusCode: 409, message: "Email is already registered" },
        409,
      ),
    ]);

    await assert.rejects(
      auth.registerCustomer({
        name: "Customer",
        email: "customer@example.test",
        phone: "1234567890",
        password: "Password123",
      }),
      (error) =>
        error instanceof ApiError &&
        error.status === 409 &&
        error.serverMessage === "Email is already registered",
    );
    assert.equal(localStorage.getItem("accessToken"), null);
  });

  it("restores a session and replaces the cached profile with /auth/me data", async () => {
    const cachedProfile = { ...customerProfile, name: "Old Cached Name" };
    const { auth, calls, localStorage } = createService(
      [jsonResponse(customerProfile)],
      {
        local: {
          accessToken: "saved-token",
          user: JSON.stringify(cachedProfile),
        },
      },
    );

    const session = await auth.restoreSession("customer");

    assert.equal(calls[0].url, "http://127.0.0.1:3000/auth/me");
    assert.equal(calls[0].options.headers.get("Authorization"), "Bearer saved-token");
    assert.equal(session.status, "authenticated");
    assert.equal(session.user.name, "Customer Example");
    assert.equal(
      JSON.parse(localStorage.getItem("user")).name,
      "Customer Example",
    );
  });

  it("revalidates an authenticated session after its verification interval", async () => {
    let currentTime = 1_000;
    const { auth, calls } = createService(
      [
        jsonResponse(customerProfile),
        jsonResponse({ ...customerProfile, name: "Verified Again" }),
      ],
      {
        local: {
          accessToken: "saved-token",
          user: JSON.stringify(customerProfile),
        },
        now: () => currentTime,
      },
    );

    await auth.restoreSession("customer");
    currentTime += 60_001;
    const session = await auth.restoreSession("customer");

    assert.equal(calls.length, 2);
    assert.equal(session.status, "authenticated");
    assert.equal(session.user.name, "Verified Again");
  });

  it("marks an expired token invalid without clearing its stored session", async () => {
    const savedUser = JSON.stringify(customerProfile);
    const { auth, localStorage } = createService(
      [jsonResponse({ statusCode: 401, message: "Invalid or expired token" }, 401)],
      {
        local: {
          accessToken: "expired-token",
          user: savedUser,
        },
      },
    );

    const session = await auth.restoreSession("customer");

    assert.equal(session.status, "invalid");
    assert.equal(localStorage.getItem("accessToken"), "expired-token");
    assert.equal(localStorage.getItem("user"), savedUser);
    assert.equal(auth.isAuthenticated("customer"), false);
    assert.equal(auth.getToken("customer"), null);
  });

  it("keeps an invalid token unavailable after a forced retry has a network failure", async () => {
    const { auth, localStorage } = createService(
      [
        jsonResponse({ statusCode: 401, message: "Invalid token" }, 401),
        new TypeError("fetch failed"),
      ],
      {
        local: {
          accessToken: "invalid-token",
          user: JSON.stringify(customerProfile),
        },
      },
    );

    await auth.restoreSession("customer");
    const retry = await auth.restoreSession("customer", { force: true });

    assert.equal(retry.status, "invalid");
    assert.equal(auth.getToken("customer"), null);
    assert.equal(localStorage.getItem("accessToken"), "invalid-token");
  });

  it("marks a missing profile invalid without removing its token", async () => {
    const { auth, localStorage } = createService(
      [jsonResponse(null)],
      {
        local: {
          accessToken: "saved-token",
          user: JSON.stringify(customerProfile),
        },
      },
    );

    const session = await auth.restoreSession("customer");

    assert.equal(session.status, "invalid");
    assert.equal(localStorage.getItem("accessToken"), "saved-token");
  });

  it("keeps a cached session on network failure", async () => {
    const savedUser = JSON.stringify(customerProfile);
    const { auth, localStorage } = createService(
      [new TypeError("fetch failed")],
      {
        local: {
          accessToken: "saved-token",
          user: savedUser,
        },
      },
    );

    const session = await auth.restoreSession("customer");

    assert.equal(session.status, "unavailable");
    assert.equal(session.user.role, "CUSTOMER");
    assert.equal(localStorage.getItem("accessToken"), "saved-token");
    assert.equal(localStorage.getItem("user"), savedUser);
    assert.equal(auth.isAuthenticated("customer"), false);
  });

  it("invalidates only the matching context after HTTP 401", async () => {
    const { auth, localStorage, sessionStorage } = createService(
      [jsonResponse({ message: "Invalid token" }, 401)],
      {
        local: {
          accessToken: "customer-token",
          user: JSON.stringify(customerProfile),
          adminAccessToken: "admin-token",
          adminUser: JSON.stringify(adminProfile),
        },
      },
    );

    const customer = await auth.restoreSession("customer");

    assert.equal(customer.status, "invalid");
    assert.equal(auth.getToken("customer"), null);
    assert.equal(localStorage.getItem("accessToken"), "customer-token");
    assert.equal(auth.getToken("admin"), "admin-token");
    assert.equal(auth.state.admin.status, "cached");
    assert.equal(sessionStorage.getItem("adminAccessToken"), null);
  });

  it("does not invalidate a session after HTTP 403", async () => {
    const { auth, localStorage } = createService(
      [jsonResponse({ message: "Forbidden" }, 403)],
      {
        local: {
          adminAccessToken: "admin-token",
          adminUser: JSON.stringify(adminProfile),
        },
      },
    );

    const session = await auth.restoreSession("admin");

    assert.equal(session.status, "forbidden");
    assert.equal(auth.getToken("admin"), "admin-token");
    assert.equal(localStorage.getItem("adminAccessToken"), "admin-token");
  });

  it("invalidates only the context that received a protected request 401", async () => {
    const { auth, localStorage } = createService([], {
      local: {
        accessToken: "customer-token",
        user: JSON.stringify(customerProfile),
        adminAccessToken: "admin-token",
        adminUser: JSON.stringify(adminProfile),
      },
    });

    await fetchWithAuthContext(
      "admin",
      "/private",
      { headers: { Authorization: "Bearer admin-token" } },
      {
        service: auth,
        fetchImpl: async () => new Response(null, { status: 401 }),
      },
    );

    assert.equal(auth.getToken("admin"), null);
    assert.equal(auth.getToken("customer"), "customer-token");
    assert.equal(localStorage.getItem("adminAccessToken"), "admin-token");
  });

  it("uses sessionStorage when Remember Me is disabled", async () => {
    const { auth, localStorage, sessionStorage } = createService([
      jsonResponse({ accessToken: "new-token", user: customerProfile }),
    ], {
      local: {
        accessToken: "old-token",
        user: JSON.stringify(customerProfile),
      },
    });

    await auth.loginCustomer(
      { email: customerProfile.email, password: "Password123" },
      false,
    );

    assert.equal(localStorage.getItem("accessToken"), null);
    assert.equal(sessionStorage.getItem("accessToken"), "new-token");
    assert.equal(sessionStorage.getItem("user") !== null, true);
  });

  it("moves an existing session into localStorage when Remember Me is enabled", async () => {
    const { auth, localStorage, sessionStorage } = createService(
      [jsonResponse({ accessToken: "remembered-token", user: customerProfile })],
      {
        session: {
          accessToken: "temporary-token",
          user: JSON.stringify(customerProfile),
        },
      },
    );

    await auth.loginCustomer(
      { email: customerProfile.email, password: "Password123" },
      true,
    );

    assert.equal(localStorage.getItem("accessToken"), "remembered-token");
    assert.equal(sessionStorage.getItem("accessToken"), null);
    assert.equal(sessionStorage.getItem("user"), null);
  });

  it("admin logoutEverywhere clears this device first, then asks the server to end other sessions", async () => {
    const { auth, calls, localStorage } = createService(
      [jsonResponse({ message: "Signed out on all devices.", allDevices: true })],
      {
        local: {
          accessToken: "customer-token",
          adminAccessToken: "admin-token",
          adminUser: JSON.stringify(adminProfile),
          adminLoggedIn: "true",
        },
      },
    );

    const pending = auth.logoutEverywhere("admin");
    assert.equal(localStorage.getItem("adminAccessToken"), null);
    assert.equal(await pending, true);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "http://127.0.0.1:3000/auth/logout");
    assert.equal(calls[0].options.method, "POST");
    assert.equal(
      new Headers(calls[0].options.headers).get("Authorization"),
      "Bearer admin-token",
    );
    assert.equal(localStorage.getItem("accessToken"), "customer-token");
  });

  it("admin logoutEverywhere still signs out locally when the server is unreachable", async () => {
    const { auth, localStorage } = createService([new TypeError("offline")], {
      local: {
        adminAccessToken: "admin-token",
        adminUser: JSON.stringify(adminProfile),
        adminLoggedIn: "true",
      },
    });

    assert.equal(await auth.logoutEverywhere("admin"), false);
    assert.equal(localStorage.getItem("adminAccessToken"), null);
    assert.equal(auth.isAuthenticated("admin"), false);
  });

  it("logoutEverywhere without a session makes no request", async () => {
    const { auth, calls } = createService([]);

    assert.equal(await auth.logoutEverywhere("admin"), false);
    assert.equal(calls.length, 0);
  });

  it("admin logout preserves the customer session", () => {
    const { auth, localStorage, sessionStorage } = createService([], {
      local: {
        accessToken: "customer-token",
        user: JSON.stringify(customerProfile),
        adminAccessToken: "admin-token",
        adminUser: JSON.stringify(adminProfile),
        adminLoggedIn: "true",
      },
      session: {
        accessToken: "old-customer-token",
        user: JSON.stringify(customerProfile),
        adminAccessToken: "old-admin-token",
        adminUser: JSON.stringify(adminProfile),
        adminLoggedIn: "true",
      },
    });

    auth.logout("admin");
    assert.equal(localStorage.getItem("adminAccessToken"), null);
    assert.equal(sessionStorage.getItem("adminAccessToken"), null);
    assert.equal(localStorage.getItem("adminUser"), null);
    assert.equal(localStorage.getItem("accessToken"), "customer-token");
    assert.equal(sessionStorage.getItem("accessToken"), "old-customer-token");
  });

  it("customer logout preserves the admin session", () => {
    const { auth, localStorage, sessionStorage } = createService([], {
      local: {
        accessToken: "customer-token",
        user: JSON.stringify(customerProfile),
        adminAccessToken: "admin-token",
        adminUser: JSON.stringify(adminProfile),
        adminLoggedIn: "true",
      },
      session: {
        accessToken: "old-customer-token",
        user: JSON.stringify(customerProfile),
        adminAccessToken: "old-admin-token",
        adminUser: JSON.stringify(adminProfile),
        adminLoggedIn: "true",
      },
    });

    auth.logout("customer");

    assert.equal(localStorage.getItem("accessToken"), null);
    assert.equal(sessionStorage.getItem("accessToken"), null);
    assert.equal(localStorage.getItem("adminAccessToken"), "admin-token");
    assert.equal(sessionStorage.getItem("adminAccessToken"), "old-admin-token");
  });

  it("redirects customers away from admin routes and protects customer routes", async () => {
    const { auth } = createService([jsonResponse(customerProfile)], {
      local: {
        accessToken: "customer-token",
        user: JSON.stringify(customerProfile),
      },
    });

    assert.deepEqual(
      await authorizeRoute(
        { meta: { requiresAdmin: true }, fullPath: "/admin/dashboard" },
        auth,
      ),
      {
        name: "Login",
        query: { redirect: "/admin/dashboard" },
      },
    );
    assert.deepEqual(
      await authorizeRoute(
        { meta: { requiresCustomer: true }, fullPath: "/account" },
        auth,
      ),
      true,
    );
    assert.equal(await authorizeRoute({ meta: {}, fullPath: "/dresses" }, auth), true);

    const anonymous = createService([]);
    assert.deepEqual(
      await authorizeRoute(
        { meta: { requiresCustomer: true }, fullPath: "/account" },
        anonymous.auth,
      ),
      { name: "Login", query: { redirect: "/account" } },
    );
  });

  it("allows an admin to access an admin route after profile verification", async () => {
    const { auth, calls } = createService([jsonResponse(adminProfile)], {
      local: {
        adminAccessToken: "admin-token",
        adminUser: JSON.stringify(adminProfile),
        adminLoggedIn: "true",
      },
    });

    assert.deepEqual(
      await authorizeRoute(
        { meta: { requiresAdmin: true }, fullPath: "/admin/dashboard" },
        auth,
      ),
      true,
    );
    assert.equal(calls[0].options.headers.get("Authorization"), "Bearer admin-token");
  });

  it("does not authorize an offline admin route and preserves its cached profile", async () => {
    const { auth, localStorage } = createService(
      [new TypeError("fetch failed")],
      {
        local: {
          adminAccessToken: "saved-admin-token",
          adminUser: JSON.stringify(adminProfile),
        },
      },
    );

    assert.deepEqual(
      await authorizeRoute(
        { meta: { requiresAdmin: true }, fullPath: "/admin/dashboard" },
        auth,
      ),
      {
        name: "Login",
        query: {
          redirect: "/admin/dashboard",
          authUnavailable: "1",
        },
      },
    );
    assert.equal(localStorage.getItem("adminAccessToken"), "saved-admin-token");
    assert.equal(auth.state.admin.user.name, adminProfile.name);
    assert.equal(auth.isAuthenticated("admin"), false);
  });

  it("does not authorize an offline customer route and preserves its cached profile", async () => {
    const { auth, localStorage } = createService(
      [new TypeError("fetch failed")],
      {
        local: {
          accessToken: "saved-customer-token",
          user: JSON.stringify(customerProfile),
        },
      },
    );

    assert.deepEqual(
      await authorizeRoute(
        { meta: { requiresCustomer: true }, fullPath: "/account?tab=orders" },
        auth,
      ),
      {
        name: "Login",
        query: {
          redirect: "/account?tab=orders",
          authUnavailable: "1",
        },
      },
    );
    assert.equal(localStorage.getItem("accessToken"), "saved-customer-token");
    assert.equal(auth.state.customer.user.name, customerProfile.name);
    assert.equal(auth.isAuthenticated("customer"), false);
  });

  it("does not restore a customer session after a delayed response and logout", async () => {
    const pendingResponse = deferred();
    const { auth, localStorage } = createService(
      [pendingResponse.promise],
      {
        local: {
          accessToken: "saved-token",
          user: JSON.stringify(customerProfile),
        },
      },
    );

    const restoration = auth.restoreSession("customer");
    auth.logout("customer");
    pendingResponse.resolve(jsonResponse(customerProfile));

    const session = await restoration;

    assert.equal(session.status, "anonymous");
    assert.equal(session.hasToken, false);
    assert.equal(session.user, null);
    assert.equal(localStorage.getItem("accessToken"), null);
  });

  it("keeps customer restoration independent from admin logout revisions", async () => {
    const pendingResponse = deferred();
    const { auth } = createService(
      [pendingResponse.promise],
      {
        local: {
          accessToken: "customer-token",
          user: JSON.stringify(customerProfile),
          adminAccessToken: "admin-token",
          adminUser: JSON.stringify(adminProfile),
        },
      },
    );

    const restoration = auth.restoreSession("customer");
    auth.logout("admin");
    pendingResponse.resolve(jsonResponse(customerProfile));

    const session = await restoration;

    assert.equal(session.status, "authenticated");
    assert.equal(auth.getToken("customer"), "customer-token");
    assert.equal(auth.getToken("admin"), null);
  });

  it("ignores a delayed response after a cross-tab token replacement", async () => {
    const pendingResponse = deferred();
    const eventTarget = new MemoryEventTarget();
    const replacementProfile = { ...customerProfile, name: "Replacement User" };
    const { auth, localStorage } = createService(
      [pendingResponse.promise],
      {
        local: {
          accessToken: "old-token",
          user: JSON.stringify(customerProfile),
        },
        eventTarget,
      },
    );

    const restoration = auth.restoreSession("customer");
    localStorage.setItem("accessToken", "replacement-token");
    localStorage.setItem("user", JSON.stringify(replacementProfile));
    eventTarget.dispatchEvent({ type: "storage", key: "accessToken" });
    pendingResponse.resolve(jsonResponse(customerProfile));

    const session = await restoration;

    assert.equal(session.status, "cached");
    assert.equal(session.hasToken, true);
    assert.equal(auth.getToken("customer"), "replacement-token");
    assert.equal(session.user.name, "Replacement User");
  });

  it("does not authorize an offline admin route with only a stored token", async () => {
    const { auth } = createService(
      [new TypeError("fetch failed")],
      { local: { adminAccessToken: "saved-admin-token" } },
    );

    assert.deepEqual(
      await authorizeRoute(
        { meta: { requiresAdmin: true }, fullPath: "/admin/dashboard" },
        auth,
      ),
      {
        name: "Login",
        query: {
          redirect: "/admin/dashboard",
          authUnavailable: "1",
        },
      },
    );
    assert.equal(auth.state.admin.user, null);
  });

  it("lets every staff role sign in to the admin area but never a customer", async () => {
    for (const role of ["SUPER_ADMIN", "PRODUCT_MANAGER", "REPORTS_MANAGER"]) {
      const profile = { ...adminProfile, role, permissions: ["dashboard.view"] };
      const { auth } = createService([
        jsonResponse({ accessToken: `${role}-token`, user: profile }),
      ]);
      const user = await auth.loginAdmin({
        email: "team@example.test",
        password: "Password123",
      });
      assert.equal(user.role, role);
    }

    const { auth } = createService([
      jsonResponse({ accessToken: "customer-token", user: customerProfile }),
    ]);
    await assert.rejects(
      auth.loginAdmin({ email: "c@example.test", password: "Password123" }),
      /valid administrator session/,
    );
  });

  it("stores a Super Admin session beside the customer session and opens the dashboard", async () => {
    const superAdmin = {
      ...adminProfile,
      id: 1,
      role: "SUPER_ADMIN",
      permissions: Object.values(PERMISSIONS),
    };
    const { auth, calls, localStorage } = createService(
      [jsonResponse({ accessToken: "super-token", user: superAdmin })],
      {
        local: {
          accessToken: "customer-token",
          user: JSON.stringify(customerProfile),
        },
      },
    );

    const user = await auth.loginAdmin({
      email: "owner@example.test",
      password: "OwnerPass123",
    });

    assert.equal(calls[0].url, "http://127.0.0.1:3000/auth/admin-login");
    assert.equal(user.role, "SUPER_ADMIN");
    assert.equal(localStorage.getItem("adminAccessToken"), "super-token");
    assert.equal(localStorage.getItem("adminLoggedIn"), "true");
    const storedAdmin = JSON.parse(localStorage.getItem("adminUser"));
    assert.equal(storedAdmin.role, "SUPER_ADMIN");
    assert.deepEqual(storedAdmin.permissions, superAdmin.permissions);
    assert.equal(auth.isAuthenticated("admin"), true);
    assert.equal(homePathFor(user), "/admin/dashboard");

    // The customer session is a separate session and stays untouched.
    assert.equal(localStorage.getItem("accessToken"), "customer-token");
    assert.deepEqual(JSON.parse(localStorage.getItem("user")), customerProfile);
    assert.equal(auth.getToken("customer"), "customer-token");
    assert.equal(auth.getToken("admin"), "super-token");
  });

  it("creates no admin session when the server refuses a customer (not_staff)", async () => {
    const { auth, localStorage } = createService(
      [
        jsonResponse(
          {
            statusCode: 401,
            message: "You do not have permission to access the admin panel",
          },
          401,
        ),
      ],
      {
        local: {
          accessToken: "customer-token",
          user: JSON.stringify(customerProfile),
        },
      },
    );

    await assert.rejects(
      auth.loginAdmin({ email: "customer@example.test", password: "Pass12345" }),
      (error) =>
        error instanceof ApiError &&
        error.status === 401 &&
        error.serverMessage ===
          "You do not have permission to access the admin panel",
    );
    assert.equal(localStorage.getItem("adminAccessToken"), null);
    assert.equal(localStorage.getItem("adminUser"), null);
    assert.equal(localStorage.getItem("adminLoggedIn"), null);
    assert.equal(auth.isAuthenticated("admin"), false);
    // The refusal does not sign the customer out either.
    assert.equal(localStorage.getItem("accessToken"), "customer-token");
    assert.equal(auth.getToken("customer"), "customer-token");
    assert.equal(auth.getToken("admin"), null);
  });

  it("sends staff without the route permission to the access-denied page", async () => {
    const productManager = {
      ...adminProfile,
      role: "PRODUCT_MANAGER",
      permissions: ["dashboard.view", "products.view"],
    };
    const stored = {
      local: {
        adminAccessToken: "pm-token",
        adminUser: JSON.stringify(productManager),
      },
    };

    const allowed = createService([jsonResponse(productManager)], stored);
    assert.equal(
      await authorizeRoute(
        {
          meta: { requiresAdmin: true, permission: "products.view" },
          fullPath: "/admin/products",
        },
        allowed.auth,
      ),
      true,
    );

    const denied = createService([jsonResponse(productManager)], stored);
    assert.deepEqual(
      await authorizeRoute(
        {
          meta: { requiresAdmin: true, permission: "admin.manage" },
          fullPath: "/admin/team",
        },
        denied.auth,
      ),
      { name: "AdminForbidden", query: { from: "/admin/team" } },
    );
  });
});

describe("unified sign-in", () => {
  const superAdmin = {
    ...adminProfile,
    id: 1,
    role: "SUPER_ADMIN",
    permissions: Object.values(PERMISSIONS),
  };

  it("signs a customer in through /auth/login and keeps the session in the customer area", async () => {
    const { auth, calls, localStorage } = createService([
      jsonResponse({ accessToken: "customer-token", user: customerProfile }),
      jsonResponse(customerProfile),
    ]);

    const result = await auth.signIn(
      { email: " Customer@Example.TEST ", password: "Password123" },
      true,
    );

    assert.equal(result.context, "customer");
    assert.equal(result.user.role, "CUSTOMER");
    assert.equal(calls[0].url, "http://127.0.0.1:3000/auth/login");
    assert.equal(calls[1].url, "http://127.0.0.1:3000/auth/me");
    assert.equal(calls[1].options.headers.get("Authorization"), "Bearer customer-token");
    assert.equal(localStorage.getItem("accessToken"), "customer-token");
    assert.equal(localStorage.getItem("adminAccessToken"), null);
    assert.equal(auth.isAuthenticated("customer"), true);
  });

  it("signs ADMIN and SUPER_ADMIN in on the same page and stores an admin session", async () => {
    for (const profile of [adminProfile, superAdmin]) {
      const { auth, calls, localStorage } = createService([
        jsonResponse({ accessToken: `${profile.role}-token`, user: profile }),
        jsonResponse(profile),
      ]);

      const result = await auth.signIn({ email: profile.email, password: "Password123" });

      assert.equal(result.context, "admin");
      assert.equal(result.user.role, profile.role);
      // Same endpoint as customers: the page never picks a role.
      assert.equal(calls[0].url, "http://127.0.0.1:3000/auth/login");
      assert.equal(localStorage.getItem("adminAccessToken"), `${profile.role}-token`);
      assert.equal(localStorage.getItem("accessToken"), null);
      assert.equal(auth.isAuthenticated("admin"), true);
      assert.equal(auth.isAuthenticated("customer"), false);
    }
  });

  it("ends a customer session in this browser when a staff member signs in", async () => {
    const { auth, localStorage } = createService(
      [
        jsonResponse({ accessToken: "super-token", user: superAdmin }),
        jsonResponse(superAdmin),
      ],
      { local: { accessToken: "old-customer-token", user: JSON.stringify(customerProfile) } },
    );

    await auth.signIn({ email: superAdmin.email, password: "Password123" });

    assert.equal(localStorage.getItem("accessToken"), null);
    assert.equal(localStorage.getItem("user"), null);
    assert.equal(localStorage.getItem("adminAccessToken"), "super-token");
  });

  it("uses the role the server confirms on /auth/me, not the login response", async () => {
    const { auth, localStorage } = createService([
      jsonResponse({ accessToken: "token", user: adminProfile }),
      // The server now says this account is a customer: no admin session.
      jsonResponse(customerProfile),
    ]);

    await assert.rejects(
      auth.signIn({ email: adminProfile.email, password: "Password123" }),
      /could not confirm your session/,
    );
    assert.equal(localStorage.getItem("adminAccessToken"), null);
    assert.equal(auth.isAuthenticated("admin"), false);
  });

  it("stores nothing for an unknown role or a response without a token", async () => {
    for (const body of [
      { accessToken: "t", user: { ...customerProfile, role: "OWNER" } },
      { user: customerProfile },
      { accessToken: "t", user: { ...customerProfile, id: 0 } },
    ]) {
      const { auth, localStorage, calls } = createService([jsonResponse(body)]);
      await assert.rejects(
        auth.signIn({ email: "x@example.test", password: "Password123" }),
        /did not return a valid session/,
      );
      assert.equal(calls.length, 1);
      assert.equal(localStorage.getItem("accessToken"), null);
      assert.equal(localStorage.getItem("adminAccessToken"), null);
    }
  });

  it("passes the server's message through for wrong credentials and stores nothing", async () => {
    const { auth, localStorage } = createService([
      jsonResponse({ message: "Invalid email or password" }, 401),
    ]);
    await assert.rejects(
      auth.signIn({ email: "x@example.test", password: "wrong" }),
      (error) => error instanceof ApiError && error.status === 401,
    );
    assert.equal(localStorage.getItem("accessToken"), null);
    assert.equal(localStorage.getItem("adminAccessToken"), null);
  });

  it("honours Remember Me for staff too", async () => {
    const { auth, localStorage, sessionStorage } = createService([
      jsonResponse({ accessToken: "admin-token", user: adminProfile }),
      jsonResponse(adminProfile),
    ]);
    await auth.signIn({ email: adminProfile.email, password: "Password123" }, false);
    assert.equal(sessionStorage.getItem("adminAccessToken"), "admin-token");
    assert.equal(localStorage.getItem("adminAccessToken"), null);
  });
});

describe("post-login redirect", () => {
  const superAdmin = { ...adminProfile, role: "SUPER_ADMIN", permissions: Object.values(PERMISSIONS) };

  it("sends staff to the admin area", () => {
    assert.equal(postLoginPath(superAdmin), homePathFor(superAdmin));
    assert.equal(postLoginPath(adminProfile, "/"), homePathFor(adminProfile));
    assert.equal(postLoginPath(superAdmin, "/admin/team"), "/admin/team");
    assert.equal(postLoginPath(superAdmin, "/account"), homePathFor(superAdmin));
    assert.equal(postLoginPath(superAdmin, "//evil.example/admin/x"), homePathFor(superAdmin));
  });

  it("sends customers back to the shop, never into the admin area", () => {
    assert.equal(postLoginPath(customerProfile), "/");
    assert.equal(postLoginPath(customerProfile, "/account"), "/account");
    assert.equal(postLoginPath(customerProfile, "/cart?x=1"), "/cart?x=1");
    assert.equal(postLoginPath(customerProfile, "/admin"), "/");
    assert.equal(postLoginPath(customerProfile, "/admin/dashboard"), "/");
    assert.equal(postLoginPath(customerProfile, "/login"), "/");
    assert.equal(postLoginPath(customerProfile, "https://evil.example"), "/");
    assert.equal(postLoginPath(customerProfile, "//evil.example"), "/");
    assert.equal(postLoginPath(customerProfile, "/\\evil.example"), "/");
  });
});

describe("/admin front door", () => {
  it("opens the dashboard for signed-in staff", async () => {
    const { auth } = createService([jsonResponse(adminProfile)], {
      local: { adminAccessToken: "admin-token", adminUser: JSON.stringify(adminProfile) },
    });
    assert.equal(await adminEntry({ query: {} }, auth), homePathFor(adminProfile));
  });

  it("sends everyone else to the shared sign-in page, keeping notices", async () => {
    const anonymous = createService([]);
    assert.deepEqual(
      await adminEntry({ query: { expired: "1", redirect: "/admin/team" } }, anonymous.auth),
      { name: "Login", query: { expired: "1", redirect: "/admin/team" } },
    );

    const customer = createService([], {
      local: { accessToken: "customer-token", user: JSON.stringify(customerProfile) },
    });
    assert.deepEqual(await adminEntry({ query: {} }, customer.auth), {
      name: "Login",
      query: {},
    });

    const expired = createService([jsonResponse({ message: "expired" }, 401)], {
      local: { adminAccessToken: "old", adminUser: JSON.stringify(adminProfile) },
    });
    assert.deepEqual(await adminEntry({ query: {} }, expired.auth), {
      name: "Login",
      query: {},
    });
  });
});
