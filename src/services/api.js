const DEFAULT_API_URL = "http://127.0.0.1:3000";

export function normalizeBaseUrl(value) {
  const normalized = (typeof value === "string" ? value.trim() : "").replace(
    /\/+$/,
    "",
  );

  return normalized || DEFAULT_API_URL;
}

export function resolveApiBaseUrl(
  value,
  { production = import.meta.env?.PROD } = {},
) {
  const configuredUrl =
    typeof value === "string" ? value.trim().replace(/\/+$/, "") : "";

  if (!configuredUrl && production) {
    throw new Error("VITE_API_URL is required for production.");
  }

  return configuredUrl || DEFAULT_API_URL;
}

export const API_BASE_URL = resolveApiBaseUrl(
  import.meta.env?.VITE_API_URL,
);

export class ApiError extends Error {
  constructor(status, serverMessage) {
    super(`Request failed (${status}): ${serverMessage}`);
    this.name = "ApiError";
    this.status = status;
    this.serverMessage = serverMessage;
  }
}

export class ApiNetworkError extends Error {
  constructor(message = "Network request failed. Check your connection and API URL.") {
    super(message);
    this.name = "ApiNetworkError";
  }
}

// A request that got no answer in time. It extends ApiNetworkError so that
// existing "connection problem" handling keeps working unchanged.
export class ApiTimeoutError extends ApiNetworkError {
  constructor(timeoutMs) {
    super(`The server did not respond within ${Math.round(timeoutMs / 1000)} seconds.`);
    this.name = "ApiTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

// GET requests stop waiting after this long. Other methods (uploads, orders)
// have no default timeout and only use one when a caller passes timeoutMs.
export const DEFAULT_GET_TIMEOUT_MS = 20_000;
// Pauses between retries. The backend runs on a plan that sleeps when idle
// and needs up to about a minute to wake, answering 502/503 or not at all
// meanwhile, so the later pauses are longer.
export const DEFAULT_RETRY_DELAYS_MS = [1_000, 3_000, 5_000, 5_000, 8_000, 8_000, 10_000, 10_000];
export const MAX_RETRIES = 10;

// Statuses a sleeping or restarting backend returns while it comes up.
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

export function isRetryableApiError(error) {
  return (
    error instanceof ApiNetworkError ||
    (error instanceof ApiError && RETRYABLE_STATUSES.has(error.status))
  );
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveTimeout(method, options) {
  if (options.timeoutMs === undefined) {
    return method === "GET" ? DEFAULT_GET_TIMEOUT_MS : 0;
  }
  const timeoutMs = Number(options.timeoutMs);
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
    throw new TypeError("timeoutMs must be a non-negative number.");
  }
  return timeoutMs;
}

// Optional cap on the total time spent retrying (milliseconds).
function resolveRetryBudget(options) {
  if (options.retryBudgetMs === undefined) return Infinity;
  const budget = Number(options.retryBudgetMs);
  if (!Number.isFinite(budget) || budget < 0) {
    throw new TypeError("retryBudgetMs must be a non-negative number.");
  }
  return budget;
}

function resolveRetries(method, options) {
  if (options.retries === undefined) {
    return 0;
  }
  const retries = Number(options.retries);
  if (!Number.isSafeInteger(retries) || retries < 0 || retries > MAX_RETRIES) {
    throw new TypeError(`retries must be an integer from 0 to ${MAX_RETRIES}.`);
  }
  // Only GET is retried: repeating a POST, PATCH or DELETE could place an
  // order or change data twice.
  if (retries > 0 && method !== "GET") {
    throw new TypeError("Only GET requests can be retried.");
  }
  return retries;
}

function isFormData(value) {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

function parseResponseText(text) {
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function getServerMessage(body, statusText) {
  const message = body && typeof body === "object" ? body.message : undefined;
  const text = Array.isArray(message)
    ? message.filter((part) => typeof part === "string").join(", ")
    : typeof message === "string"
      ? message
      : "";
  // Intentionally strips control characters from server-provided messages.
  // eslint-disable-next-line no-control-regex
  const safeMessage = text.replace(/[\u0000-\u001f\u007f]/g, " ").trim();

  return (safeMessage || statusText || "Request failed").slice(0, 500);
}

function resolveAuthHeader(auth) {
  if (auth === undefined) {
    return undefined;
  }

  if (
    !auth ||
    !["customer", "admin"].includes(auth.context) ||
    typeof auth.token !== "string" ||
    !auth.token.trim()
  ) {
    throw new TypeError(
      'Authentication requires a "customer" or "admin" context and a token.',
    );
  }

  return `Bearer ${auth.token.trim()}`;
}

export function createApiClient({
  baseUrl,
  fetchImpl,
  sleep = defaultSleep,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  now = () => Date.now(),
} = {}) {
  const apiBaseUrl = resolveApiBaseUrl(
    baseUrl ?? import.meta.env?.VITE_API_URL,
  );
  const unauthorizedHandlers = new Set();

  async function request(method, path, body, options = {}) {
    const headers = new Headers(options.headers);
    const authorization = resolveAuthHeader(options.auth);

    if (authorization) {
      headers.set("Authorization", authorization);
    } else if (headers.has("Authorization")) {
      throw new TypeError(
        'Pass authentication using the explicit "auth" option.',
      );
    }

    let requestBody;
    if (body !== undefined) {
      if (isFormData(body)) {
        headers.delete("Content-Type");
        requestBody = body;
      } else {
        if (!headers.has("Content-Type")) {
          headers.set("Content-Type", "application/json");
        }
        requestBody = JSON.stringify(body);
      }
    }

    const normalizedPath = String(path).startsWith("/")
      ? String(path)
      : `/${path}`;
    const url = `${apiBaseUrl}${normalizedPath}`;
    const timeoutMs = resolveTimeout(method, options);
    const retries = resolveRetries(method, options);
    const retryBudgetMs = resolveRetryBudget(options);
    const startedAt = now();

    for (let attempt = 0; ; attempt += 1) {
      try {
        return await attemptRequest({
          method,
          url,
          headers,
          requestBody,
          timeoutMs,
          options,
        });
      } catch (error) {
        const delays = retryDelaysMs.length ? retryDelaysMs : [0];
        const delay = delays[Math.min(attempt, delays.length - 1)];
        if (
          attempt >= retries ||
          !isRetryableApiError(error) ||
          now() - startedAt + delay > retryBudgetMs
        ) {
          throw error;
        }
        await sleep(delay);
      }
    }
  }

  async function attemptRequest({
    method,
    url,
    headers,
    requestBody,
    timeoutMs,
    options,
  }) {
    const controller =
      timeoutMs > 0 && typeof AbortController === "function"
        ? new AbortController()
        : undefined;
    let timer;
    let timedOut = false;
    const timeout =
      timeoutMs > 0
        ? new Promise((_, reject) => {
            timer = setTimeout(() => {
              timedOut = true;
              controller?.abort();
              reject(new ApiTimeoutError(timeoutMs));
            }, timeoutMs);
          })
        : undefined;
    // Keep an unobserved timeout rejection from being reported as unhandled.
    timeout?.catch(() => {});

    const withTimeout = (promise) =>
      timeout ? Promise.race([promise, timeout]) : promise;

    try {
      let response;
      try {
        const requestFetch = fetchImpl ?? globalThis.fetch;
        if (typeof requestFetch !== "function") {
          throw new Error("Fetch is unavailable");
        }

        response = await withTimeout(
          requestFetch(url, {
            method,
            headers,
            ...(requestBody === undefined ? {} : { body: requestBody }),
            ...(controller ? { signal: controller.signal } : {}),
          }),
        );
      } catch {
        throw timedOut ? new ApiTimeoutError(timeoutMs) : new ApiNetworkError();
      }

      let text;
      try {
        text = await withTimeout(response.text());
      } catch {
        throw timedOut ? new ApiTimeoutError(timeoutMs) : new ApiNetworkError();
      }

      return handleResponse(response, text, options);
    } finally {
      clearTimeout(timer);
    }
  }

  function handleResponse(response, text, options) {
    const data = parseResponseText(text);
    if (!response.ok) {
      const error = new ApiError(
        response.status,
        getServerMessage(data, response.statusText),
      );

      if (response.status === 401 && options.auth) {
        for (const handler of unauthorizedHandlers) {
          handler(options.auth.context, options.auth.token.trim());
        }
      }

      throw error;
    }

    return data;
  }

  /**
   * Starts waking a sleeping backend without waiting for it. Called once
   * when the site opens so the server is (nearly) ready by the time pages
   * ask for products. Never throws.
   */
  function wake() {
    try {
      const requestFetch = fetchImpl ?? globalThis.fetch;
      const pending = requestFetch?.(`${apiBaseUrl}/health/live`, {
        method: "GET",
        cache: "no-store",
      });
      pending?.catch?.(() => {});
    } catch {
      // Waking is only a head start; pages still retry on their own.
    }
  }

  return {
    wake,
    get: (path, options) => request("GET", path, undefined, options),
    post: (path, body, options) => request("POST", path, body, options),
    patch: (path, body, options) => request("PATCH", path, body, options),
    delete: (path, options) => request("DELETE", path, undefined, options),
    onUnauthorized: (handler) => {
      if (typeof handler !== "function") {
        throw new TypeError("Unauthorized handler must be a function.");
      }
      unauthorizedHandlers.add(handler);
      return () => unauthorizedHandlers.delete(handler);
    },
  };
}

export const api = createApiClient();
