const DEFAULT_API_URL = "http://127.0.0.1:3000";
const PLACEHOLDER_API_URL = "https://api-url-not-set.example.com";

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

if (API_BASE_URL === PLACEHOLDER_API_URL) {
  console.warn(
    "[maad-fashions] VITE_API_URL is not configured; using placeholder. Set VITE_API_URL in the deploy environment to connect the storefront to the real API.",
  );
}

export class ApiError extends Error {
  constructor(status, serverMessage) {
    super(`Request failed (${status}): ${serverMessage}`);
    this.name = "ApiError";
    this.status = status;
    this.serverMessage = serverMessage;
  }
}

export class ApiNetworkError extends Error {
  constructor() {
    super("Network request failed. Check your connection and API URL.");
    this.name = "ApiNetworkError";
  }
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

export function createApiClient({ baseUrl, fetchImpl } = {}) {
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
    let response;

    try {
      const requestFetch = fetchImpl ?? globalThis.fetch;
      if (typeof requestFetch !== "function") {
        throw new Error("Fetch is unavailable");
      }

      response = await requestFetch(url, {
        method,
        headers,
        ...(requestBody === undefined ? {} : { body: requestBody }),
      });
    } catch {
      throw new ApiNetworkError();
    }

    let text;
    try {
      text = await response.text();
    } catch {
      throw new ApiNetworkError();
    }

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

  return {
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
