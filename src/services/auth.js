import { reactive } from "vue";
import { api, ApiError, ApiNetworkError } from "./api.js";
import { canAccess, homePathFor, isStaffRole } from "../admin/access.js";

const SESSION_KEYS = {
  customer: {
    token: "accessToken",
    user: "user",
    extra: ["redirectAfterLogin"],
    acceptsRole: (role) => role === "CUSTOMER",
    loginEndpoint: "/auth/login",
  },
  admin: {
    token: "adminAccessToken",
    user: "adminUser",
    extra: ["adminLoggedIn"],
    // Every staff role may sign in to the admin area; what each one can open
    // is decided by its server-issued permissions (and enforced by the API).
    acceptsRole: isStaffRole,
    loginEndpoint: "/auth/admin-login",
  },
};
const SESSION_REVALIDATION_INTERVAL_MS = 60_000;

function getBrowserStorage(name) {
  return typeof window === "undefined" ? null : window[name];
}

function parseUser(value) {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function createSessionState() {
  return {
    token: null,
    user: null,
    status: "anonymous",
    loading: false,
    verifiedAt: null,
  };
}

export function createAuthService(options = {}) {
  const apiClient = options.apiClient ?? api;
  const localStorage = Object.prototype.hasOwnProperty.call(
    options,
    "localStorage",
  )
    ? options.localStorage
    : getBrowserStorage("localStorage");
  const sessionStorage = Object.prototype.hasOwnProperty.call(
    options,
    "sessionStorage",
  )
    ? options.sessionStorage
    : getBrowserStorage("sessionStorage");
  const eventTarget = Object.prototype.hasOwnProperty.call(
    options,
    "eventTarget",
  )
    ? options.eventTarget
    : typeof window === "undefined"
      ? null
      : window;
  const now = typeof options.now === "function" ? options.now : Date.now;
  const storageByName = { localStorage, sessionStorage };
  const state = reactive({
    customer: createSessionState(),
    admin: createSessionState(),
  });
  const sourceByContext = { customer: null, admin: null };
  const pendingByContext = { customer: null, admin: null };
  const pendingTokenByContext = { customer: null, admin: null };
  const revisionByContext = { customer: 0, admin: 0 };

  function getConfig(context) {
    const config = SESSION_KEYS[context];
    if (!config) {
      throw new TypeError('Authentication context must be "customer" or "admin".');
    }
    return config;
  }

  function findStoredSession(context) {
    const config = getConfig(context);

    for (const storageName of ["localStorage", "sessionStorage"]) {
      const storage = storageByName[storageName];
      const token = storage?.getItem(config.token);

      if (token) {
        return {
          token,
          user: parseUser(storage.getItem(config.user)),
          storageName,
        };
      }
    }

    return null;
  }

  function sessionSnapshot(context) {
    const session = state[context];
    return {
      status: session.status,
      user: session.user,
      hasToken: Boolean(session.token),
    };
  }

  function isVerificationFresh(session) {
    return (
      Number.isFinite(session.verifiedAt) &&
      now() >= session.verifiedAt &&
      now() - session.verifiedAt < SESSION_REVALIDATION_INTERVAL_MS
    );
  }

  function refreshFromStorage(context) {
    getConfig(context);
    const stored = findStoredSession(context);
    const session = state[context];
    const storedToken = stored?.token ?? null;

    if (session.token !== storedToken) {
      revisionByContext[context] += 1;
      pendingByContext[context] = null;
      pendingTokenByContext[context] = null;
      session.loading = false;
      session.verifiedAt = null;
    }

    if (!stored) {
      session.token = null;
      session.user = null;
      session.status = "anonymous";
      sourceByContext[context] = null;
      return sessionSnapshot(context);
    }

    sourceByContext[context] = stored.storageName;
    if (session.token !== stored.token) {
      session.token = stored.token;
      session.user = stored.user;
      session.status = "cached";
    } else if (session.status === "anonymous") {
      session.user = stored.user;
      session.status = "cached";
    } else if (!session.user && stored.user) {
      session.user = stored.user;
    }

    return sessionSnapshot(context);
  }

  function notifyAuthChanged() {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("auth-changed"));
    }
  }

  function persistSession(context, token, user, rememberMe) {
    const config = getConfig(context);
    const destinationName = rememberMe ? "localStorage" : "sessionStorage";
    const otherName = rememberMe ? "sessionStorage" : "localStorage";
    const destination = storageByName[destinationName];
    const other = storageByName[otherName];

    if (!destination) {
      throw new Error("Browser storage is unavailable for this session.");
    }

    destination.setItem(config.token, token);
    destination.setItem(config.user, JSON.stringify(user));
    if (context === "admin") {
      destination.setItem("adminLoggedIn", "true");
    }

    if (other) {
      other.removeItem(config.token);
      other.removeItem(config.user);
      for (const key of config.extra) {
        if (key !== "redirectAfterLogin") {
          other.removeItem(key);
        }
      }
    }

    sourceByContext[context] = destinationName;
    Object.assign(state[context], {
      token,
      user,
      status: "authenticated",
      loading: false,
      verifiedAt: now(),
    });
    notifyAuthChanged();
  }

  function isProfileForContext(user, context) {
    return (
      Boolean(user) &&
      typeof user === "object" &&
      Number.isSafeInteger(user.id) &&
      user.id > 0 &&
      getConfig(context).acceptsRole(user.role)
    );
  }

  async function login(context, credentials, rememberMe = true) {
    const config = getConfig(context);
    const revision = ++revisionByContext[context];
    pendingByContext[context] = null;
    pendingTokenByContext[context] = null;
    state[context].loading = false;

    const result = await apiClient.post(config.loginEndpoint, {
      email: credentials.email.trim().toLowerCase(),
      password: credentials.password,
    });

    if (revision !== revisionByContext[context]) {
      throw new Error("The login request was cancelled.");
    }

    if (
      !result ||
      typeof result.accessToken !== "string" ||
      !result.accessToken ||
      !isProfileForContext(result.user, context)
    ) {
      throw new Error(
        context === "admin"
          ? "The backend did not return a valid administrator session."
          : "The backend did not return a valid customer session.",
      );
    }

    persistSession(context, result.accessToken, result.user, rememberMe);
    return result.user;
  }

  let signInRevision = 0;

  /**
   * One sign-in for every account type. The server checks the password and
   * returns the account's real role; nothing on this page chooses a role.
   * The session is stored for the area that role belongs to (customer or
   * admin), confirmed once more with /auth/me, and any session of the other
   * area in this browser is cleared so only one identity stays signed in.
   */
  async function signIn(credentials, rememberMe = true) {
    const revision = ++signInRevision;
    const result = await apiClient.post("/auth/login", {
      email: credentials.email.trim().toLowerCase(),
      password: credentials.password,
    });

    if (revision !== signInRevision) {
      throw new Error("The login request was cancelled.");
    }

    const context =
      result && typeof result.accessToken === "string" && result.accessToken
        ? isProfileForContext(result.user, "customer")
          ? "customer"
          : isProfileForContext(result.user, "admin")
            ? "admin"
            : null
        : null;
    if (!context) {
      throw new Error("The server did not return a valid session. Please try again.");
    }

    logout(context === "admin" ? "customer" : "admin");
    persistSession(context, result.accessToken, result.user, rememberMe);

    // The role used for redirects comes from the server's own profile.
    const verified = await restoreSession(context, { force: true });
    if (
      verified.status !== "authenticated" ||
      !isProfileForContext(verified.user, context) ||
      verified.user.id !== result.user.id
    ) {
      logout(context);
      throw new Error(
        "We could not confirm your session with the server. Please sign in again.",
      );
    }

    return { context, user: verified.user };
  }

  async function registerCustomer(details) {
    const result = await apiClient.post("/auth/register", {
      name: details.name.trim(),
      email: details.email.trim().toLowerCase(),
      phone: details.phone.trim(),
      password: details.password,
    });

    if (!result || !isProfileForContext(result.user, "customer")) {
      throw new Error("The backend did not return a valid customer profile.");
    }

    return result;
  }

  async function restoreSession(context, { force = false } = {}) {
    const config = getConfig(context);
    const stored = refreshFromStorage(context);
    const session = state[context];

    if (!stored.hasToken) {
      return sessionSnapshot(context);
    }

    if (
      !force &&
      (session.status === "invalid" || session.status === "forbidden")
    ) {
      return sessionSnapshot(context);
    }

    if (
      !force &&
      session.status === "authenticated" &&
      isVerificationFresh(session)
    ) {
      return sessionSnapshot(context);
    }

    if (
      pendingByContext[context] &&
      pendingTokenByContext[context] === session.token
    ) {
      return pendingByContext[context];
    }

    const token = session.token;
    const revision = ++revisionByContext[context];
    const cachedUser = session.user;
    const previousStatus = session.status;
    session.loading = true;

    const task = (async () => {
      try {
        let profile;
        try {
          profile = await apiClient.get("/auth/me", {
            auth: { context, token },
          });
        } catch (error) {
          if (
            !(error instanceof ApiError) &&
            !(error instanceof ApiNetworkError)
          ) {
            throw error;
          }

          refreshFromStorage(context);
          if (
            revision !== revisionByContext[context] ||
            session.token !== token
          ) {
            return sessionSnapshot(context);
          }

          if (error instanceof ApiError && error.status === 401) {
            invalidate(context, token);
          } else {
            session.user = cachedUser;
            session.status =
              previousStatus === "invalid"
                ? "invalid"
                : error instanceof ApiError && error.status === 403
                  ? "forbidden"
                  : "unavailable";
            session.verifiedAt = null;
          }
          return sessionSnapshot(context);
        }

        refreshFromStorage(context);
        if (
          revision !== revisionByContext[context] ||
          session.token !== token
        ) {
          return sessionSnapshot(context);
        }

        if (!isProfileForContext(profile, context)) {
          session.status = "invalid";
          session.user = cachedUser;
          session.verifiedAt = null;
          return sessionSnapshot(context);
        }

        session.user = profile;
        session.status = "authenticated";
        session.verifiedAt = now();
        const storageName = sourceByContext[context];
        if (storageName) {
          storageByName[storageName]?.setItem(
            config.user,
            JSON.stringify(profile),
          );
        }
        notifyAuthChanged();
        return sessionSnapshot(context);
      } finally {
        if (revision === revisionByContext[context]) {
          session.loading = false;
        }
      }
    })();

    const trackedTask = task.finally(() => {
      if (pendingByContext[context] === trackedTask) {
        pendingByContext[context] = null;
        pendingTokenByContext[context] = null;
      }
    });
    pendingByContext[context] = trackedTask;
    pendingTokenByContext[context] = token;

    return trackedTask;
  }

  function getToken(context) {
    refreshFromStorage(context);
    return state[context].status === "invalid" ? null : state[context].token;
  }

  function isAuthenticated(context) {
    refreshFromStorage(context);
    const session = state[context];

    return Boolean(
      session.token &&
        session.status === "authenticated" &&
        isVerificationFresh(session) &&
        isProfileForContext(session.user, context),
    );
  }

  function invalidate(context, token) {
    getConfig(context);
    refreshFromStorage(context);
    const session = state[context];

    if (!session.token || (token && session.token !== token)) {
      return false;
    }

    if (session.status === "invalid") {
      return true;
    }

    revisionByContext[context] += 1;
    pendingByContext[context] = null;
    pendingTokenByContext[context] = null;
    session.status = "invalid";
    session.verifiedAt = null;
    session.loading = false;
    notifyAuthChanged();
    return true;
  }

  function logout(context) {
    const config = getConfig(context);

    for (const storage of [localStorage, sessionStorage]) {
      if (!storage) {
        continue;
      }
      storage.removeItem(config.token);
      storage.removeItem(config.user);
      for (const key of config.extra) {
        storage.removeItem(key);
      }
    }

    revisionByContext[context] += 1;
    pendingByContext[context] = null;
    pendingTokenByContext[context] = null;
    sourceByContext[context] = null;
    Object.assign(state[context], createSessionState());
    notifyAuthChanged();
  }

  /**
   * Signs out and asks the server to end this account's other sign-ins.
   * For staff the server revokes every device; for customers it changes
   * nothing. The local sign-in is cleared first, so a network failure can
   * never leave someone signed in on this device.
   */
  async function logoutEverywhere(context) {
    const token = getToken(context);
    logout(context);
    if (!token) {
      return false;
    }
    try {
      await apiClient.post("/auth/logout", {}, { auth: { context, token } });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Swaps in a new token for the signed-in account (the API issues one after
   * a password change, which ends every other session). Keeps the same
   * storage and user profile.
   */
  function replaceToken(context, token) {
    const config = getConfig(context);
    if (typeof token !== "string" || !token) return false;
    const storageName = sourceByContext[context] ?? findStoredSession(context)?.storageName;
    const storage = storageName ? storageByName[storageName] : null;
    if (!storage) return false;
    storage.setItem(config.token, token);
    revisionByContext[context] += 1;
    pendingByContext[context] = null;
    pendingTokenByContext[context] = null;
    Object.assign(state[context], {
      token,
      status: "authenticated",
      loading: false,
      verifiedAt: now(),
    });
    notifyAuthChanged();
    return true;
  }

  function handleStorageChange(event) {
    for (const context of ["customer", "admin"]) {
      const config = getConfig(context);
      const keys = [config.token, config.user, ...config.extra];
      if (event.key === null || keys.includes(event.key)) {
        const session = state[context];
        revisionByContext[context] += 1;
        pendingByContext[context] = null;
        pendingTokenByContext[context] = null;
        session.loading = false;
        if (session.status === "authenticated") {
          session.status = "cached";
          session.verifiedAt = null;
        }

        if (event.key === config.user) {
          const stored = findStoredSession(context);
          if (stored?.token === session.token) {
            session.user = stored.user;
          }
        }

        refreshFromStorage(context);
        notifyAuthChanged();
      }
    }
  }

  eventTarget?.addEventListener("storage", handleStorageChange);
  apiClient.onUnauthorized?.((context, token) => invalidate(context, token));

  return {
    state,
    getToken,
    isAuthenticated,
    refreshFromStorage,
    loginCustomer: (credentials, rememberMe = true) =>
      login("customer", credentials, rememberMe),
    loginAdmin: (credentials) => login("admin", credentials, true),
    signIn,
    registerCustomer,
    restoreSession,
    replaceToken,
    invalidate,
    logout,
    logoutEverywhere,
  };
}

export const authService = createAuthService();

export async function fetchWithAuthContext(
  context,
  input,
  init = {},
  { fetchImpl = globalThis.fetch, service = authService } = {},
) {
  const response = await fetchImpl(input, init);

  if (response.status === 401) {
    const authorization = new Headers(init.headers).get("Authorization");
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    if (token) {
      service.invalidate(context, token);
    }
  }

  return response;
}

export async function authorizeRoute(to, service = authService) {
  const context = to.meta?.requiresAdmin
    ? "admin"
    : to.meta?.requiresCustomer
      ? "customer"
      : null;

  if (!context) {
    return true;
  }

  const session = await service.restoreSession(context);
  const authorized =
    session.hasToken &&
    session.status === "authenticated" &&
    SESSION_KEYS[context].acceptsRole(session.user?.role);

  if (authorized) {
    // Staff routes may also require specific permissions. The user's
    // permissions were just verified with the server (/auth/me).
    if (
      context === "admin" &&
      to.meta?.permission &&
      !canAccess(session.user, to.meta.permission)
    ) {
      return { name: "AdminForbidden", query: { from: to.fullPath } };
    }
    return true;
  }

  const query = { redirect: to.fullPath };
  if (session.status === "unavailable") {
    query.authUnavailable = "1";
  }

  // One sign-in page for every role.
  return {
    name: "Login",
    query,
  };
}

function isSafeLocalPath(value) {
  return (
    typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("\\")
  );
}

function isAdminPath(path) {
  return path === "/admin" || path.startsWith("/admin/") || path.startsWith("/admin?");
}

/**
 * Where to go after signing in, from the server-confirmed role. Staff go to
 * the admin area (a requested /admin/... page, otherwise their first allowed
 * page); customers go back to the shop page they asked for, never to /admin.
 */
export function postLoginPath(user, requested) {
  if (isStaffRole(user?.role)) {
    return isSafeLocalPath(requested) && requested.startsWith("/admin/")
      ? requested
      : homePathFor(user);
  }
  return isSafeLocalPath(requested) &&
    !isAdminPath(requested) &&
    !requested.startsWith("/login")
    ? requested
    : "/";
}

/**
 * /admin is the admin area's front door: signed-in staff go to their first
 * allowed page; anyone else goes to the shared sign-in page (with the same
 * notices, such as "session expired").
 */
export async function adminEntry(to, service = authService) {
  const session = await service.restoreSession("admin");
  if (
    session.hasToken &&
    session.status === "authenticated" &&
    isStaffRole(session.user?.role)
  ) {
    return homePathFor(session.user);
  }
  const query = { ...to.query };
  if (session.status === "unavailable") {
    query.authUnavailable = "1";
  }
  return { name: "Login", query };
}
