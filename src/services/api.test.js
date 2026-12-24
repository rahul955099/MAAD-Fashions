import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ApiError,
  ApiNetworkError,
  ApiTimeoutError,
  DEFAULT_GET_TIMEOUT_MS,
  createApiClient,
  isRetryableApiError,
  normalizeBaseUrl,
  resolveApiBaseUrl,
} from "./api.js";

function createResponse(body, { status = 200, statusText = "OK" } = {}) {
  return new Response(body, {
    status,
    statusText,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(response) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (response instanceof Error) {
      throw response;
    }
    return response instanceof Response ? response.clone() : response;
  };

  return { calls, fetchImpl };
}

describe("API client", () => {
  it("normalizes the configured base URL and removes trailing slashes", () => {
    assert.equal(
      normalizeBaseUrl(" https://api.example.test/// "),
      "https://api.example.test",
    );
    assert.equal(normalizeBaseUrl(""), "http://127.0.0.1:3000");
  });

  it("uses the local fallback when no Vite API URL is configured", () => {
    const { fetchImpl, calls } = mockFetch(createResponse("{}"));
    const client = createApiClient({ fetchImpl });

    return client.get("/health").then(() => {
      assert.equal(calls[0].url, "http://127.0.0.1:3000/health");
    });
  });

  it("requires an API URL for production builds", () => {
    assert.throws(
      () => resolveApiBaseUrl("", { production: true }),
      /VITE_API_URL is required for production/,
    );
    assert.equal(
      resolveApiBaseUrl(" https://api.example.test/// ", {
        production: true,
      }),
      "https://api.example.test",
    );
  });

  it("makes a GET request and parses a JSON response", async () => {
    const { fetchImpl, calls } = mockFetch(
      createResponse(JSON.stringify({ items: [1] })),
    );
    const client = createApiClient({
      baseUrl: "https://api.example.test/",
      fetchImpl,
    });

    assert.deepEqual(await client.get("products"), { items: [1] });
    assert.equal(calls[0].url, "https://api.example.test/products");
    assert.equal(calls[0].options.method, "GET");
  });

  it("sends a JSON POST request", async () => {
    const { fetchImpl, calls } = mockFetch(
      createResponse(JSON.stringify({ id: 7 })),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    assert.deepEqual(await client.post("/items", { name: "dress" }), {
      id: 7,
    });
    assert.equal(calls[0].options.headers.get("Content-Type"), "application/json");
    assert.equal(calls[0].options.body, JSON.stringify({ name: "dress" }));
  });

  it("makes PATCH and DELETE requests", async () => {
    const { fetchImpl, calls } = mockFetch(createResponse("{}"));
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await client.patch("/items/7", { active: false });
    await client.delete("/items/7");

    assert.equal(calls[0].options.method, "PATCH");
    assert.equal(calls[1].options.method, "DELETE");
    assert.equal(calls[1].options.body, undefined);
  });

  it("uploads FormData without setting multipart Content-Type", async () => {
    const formData = new FormData();
    formData.set("title", "sample");
    const { fetchImpl, calls } = mockFetch(createResponse("{}"));
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await client.post("/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });

    assert.equal(calls[0].options.body, formData);
    assert.equal(calls[0].options.headers.has("Content-Type"), false);
  });

  it("sends an explicitly selected customer Bearer token", async () => {
    const { fetchImpl, calls } = mockFetch(createResponse("{}"));
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await client.get("/account", {
      auth: { context: "customer", token: "customer-token" },
    });

    assert.equal(
      calls[0].options.headers.get("Authorization"),
      "Bearer customer-token",
    );
  });

  it("sends an explicitly selected admin Bearer token", async () => {
    const { fetchImpl, calls } = mockFetch(createResponse("{}"));
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await client.get("/admin", {
      auth: { context: "admin", token: "admin-token" },
    });

    assert.equal(
      calls[0].options.headers.get("Authorization"),
      "Bearer admin-token",
    );
  });

  it("makes public requests without an Authorization header", async () => {
    const { fetchImpl, calls } = mockFetch(createResponse("{}"));
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await client.get("/products");

    assert.equal(calls[0].options.headers.has("Authorization"), false);
  });

  for (const status of [401, 403, 404, 500]) {
    it(`parses NestJS HTTP ${status} errors`, async () => {
      const { fetchImpl } = mockFetch(
        createResponse(
          JSON.stringify({ statusCode: status, message: "Request rejected" }),
          { status, statusText: "Error" },
        ),
      );
      const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

      await assert.rejects(client.get("/failure"), (error) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, status);
        assert.equal(error.serverMessage, "Request rejected");
        assert.match(error.message, new RegExp(`\\(${status}\\)`));
        return true;
      });
    });
  }

  it("notifies only the matching context for authenticated HTTP 401 responses", async () => {
    const { fetchImpl } = mockFetch(
      createResponse(JSON.stringify({ message: "Unauthorized" }), {
        status: 401,
        statusText: "Unauthorized",
      }),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });
    const unauthorized = [];
    client.onUnauthorized((context, token) => {
      unauthorized.push({ context, token });
    });

    await assert.rejects(
      client.get("/private", {
        auth: { context: "admin", token: "admin-token" },
      }),
      (error) => error instanceof ApiError && error.status === 401,
    );

    assert.deepEqual(unauthorized, [
      { context: "admin", token: "admin-token" },
    ]);
  });

  it("does not notify auth handlers for HTTP 403 responses", async () => {
    const { fetchImpl } = mockFetch(
      createResponse(JSON.stringify({ message: "Forbidden" }), {
        status: 403,
        statusText: "Forbidden",
      }),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });
    let unauthorizedCount = 0;
    client.onUnauthorized(() => {
      unauthorizedCount += 1;
    });

    await assert.rejects(
      client.get("/private", {
        auth: { context: "customer", token: "customer-token" },
      }),
      (error) => error instanceof ApiError && error.status === 403,
    );

    assert.equal(unauthorizedCount, 0);
  });

  it("returns invalid JSON response content without throwing", async () => {
    const { fetchImpl } = mockFetch(
      new Response("{invalid json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    assert.equal(await client.get("/text"), "{invalid json");
  });

  it("returns null for an empty response", async () => {
    const { fetchImpl } = mockFetch(new Response(null, { status: 204 }));
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    assert.equal(await client.get("/empty"), null);
  });

  it("distinguishes network failures from HTTP errors", async () => {
    const { fetchImpl } = mockFetch(new TypeError("network unavailable"));
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await assert.rejects(client.get("/offline"), (error) => {
      assert.ok(error instanceof ApiNetworkError);
      assert.equal(error.status, undefined);
      return true;
    });
  });

  it("requires an explicit valid authentication context and token", async () => {
    const { fetchImpl, calls } = mockFetch(createResponse("{}"));
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await assert.rejects(
      client.get("/private", { auth: { context: "seller", token: "token" } }),
      TypeError,
    );
    await assert.rejects(
      client.get("/private", { auth: { context: "customer", token: "" } }),
      TypeError,
    );
    assert.equal(calls.length, 0);
  });
});

function sequenceFetch(steps) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const step = steps[Math.min(calls.length - 1, steps.length - 1)];
    if (typeof step === "function") {
      return step(url, options);
    }
    if (step instanceof Error) {
      throw step;
    }
    return step.clone();
  };
  return { calls, fetchImpl };
}

function hangUntilAborted(_url, options) {
  return new Promise((_, reject) => {
    options.signal?.addEventListener("abort", () =>
      reject(new DOMException("Aborted", "AbortError")),
    );
  });
}

const ok = () => createResponse(JSON.stringify({ ok: true }));
const status = (code) =>
  createResponse(JSON.stringify({ message: "Unavailable" }), {
    status: code,
    statusText: "Error",
  });

describe("API client timeouts and retries", () => {
  it("times out a GET that never answers and aborts the fetch", async () => {
    let aborted = false;
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl: (url, options) => {
        options.signal.addEventListener("abort", () => {
          aborted = true;
        });
        return hangUntilAborted(url, options);
      },
    });

    await assert.rejects(client.get("/slow", { timeoutMs: 20 }), (error) => {
      assert.ok(error instanceof ApiTimeoutError);
      // Existing "connection problem" handling still recognises it.
      assert.ok(error instanceof ApiNetworkError);
      assert.equal(error.timeoutMs, 20);
      return true;
    });
    assert.equal(aborted, true);
  });

  it("times out even when fetch ignores the abort signal", async () => {
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl: () => new Promise(() => {}),
    });

    await assert.rejects(
      client.get("/stuck", { timeoutMs: 15 }),
      ApiTimeoutError,
    );
  });

  it("times out a response body that stops streaming", async () => {
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl: async () => ({ ok: true, text: () => new Promise(() => {}) }),
    });

    await assert.rejects(
      client.get("/partial", { timeoutMs: 15 }),
      ApiTimeoutError,
    );
  });

  it("applies a default timeout to GET only", async () => {
    const { calls, fetchImpl } = sequenceFetch([ok()]);
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await client.get("/products");
    await client.post("/orders", { id: 1 });

    assert.ok(DEFAULT_GET_TIMEOUT_MS >= 10_000);
    assert.ok(calls[0].options.signal, "GET should carry an abort signal");
    assert.equal(calls[1].options.signal, undefined);
  });

  it("does not retry unless the caller asks", async () => {
    const { calls, fetchImpl } = sequenceFetch([new TypeError("offline")]);
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl,
      sleep: async () => {},
    });

    await assert.rejects(client.get("/products"), ApiNetworkError);
    assert.equal(calls.length, 1);
  });

  it("retries a GET through network errors and 503 until it succeeds", async () => {
    const delays = [];
    const { calls, fetchImpl } = sequenceFetch([
      new TypeError("offline"),
      status(503),
      ok(),
    ]);
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl,
      sleep: async (ms) => delays.push(ms),
      retryDelaysMs: [10, 30],
    });

    assert.deepEqual(await client.get("/products", { retries: 2 }), {
      ok: true,
    });
    assert.equal(calls.length, 3);
    assert.deepEqual(delays, [10, 30]);
  });

  it("retries a GET after a timeout", async () => {
    const { calls, fetchImpl } = sequenceFetch([hangUntilAborted, ok()]);
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl,
      sleep: async () => {},
    });

    assert.deepEqual(
      await client.get("/products", { retries: 1, timeoutMs: 15 }),
      { ok: true },
    );
    assert.equal(calls.length, 2);
  });

  it("gives up after the retry limit with the last error", async () => {
    const { calls, fetchImpl } = sequenceFetch([status(502)]);
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl,
      sleep: async () => {},
    });

    await assert.rejects(
      client.get("/products", { retries: 2 }),
      (error) => error instanceof ApiError && error.status === 502,
    );
    assert.equal(calls.length, 3);
  });

  for (const code of [400, 401, 404, 429, 500]) {
    it(`does not retry HTTP ${code}`, async () => {
      const { calls, fetchImpl } = sequenceFetch([status(code)]);
      const client = createApiClient({
        baseUrl: "https://api.test",
        fetchImpl,
        sleep: async () => {},
      });

      await assert.rejects(
        client.get("/products", { retries: 2 }),
        (error) => error instanceof ApiError && error.status === code,
      );
      assert.equal(calls.length, 1);
    });
  }

  it("refuses to retry requests that change data", async () => {
    const { calls, fetchImpl } = sequenceFetch([ok()]);
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    for (const send of [
      () => client.post("/orders", {}, { retries: 1 }),
      () => client.patch("/orders/1", {}, { retries: 1 }),
      () => client.delete("/orders/1", { retries: 1 }),
    ]) {
      await assert.rejects(send(), TypeError);
    }
    assert.equal(calls.length, 0);
  });

  it("waits through a ~minute-long backend wake-up (502s) within the budget", async () => {
    // Nine 502 answers while the server boots, then success.
    const answers = [...Array(8).fill(status(502)), ok()];
    const { calls, fetchImpl } = sequenceFetch(answers);
    let clock = 0;
    const delays = [];
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl,
      now: () => clock,
      sleep: async (ms) => {
        delays.push(ms);
        clock += ms;
      },
    });

    assert.deepEqual(
      await client.get("/products", { retries: 8, retryBudgetMs: 75_000 }),
      { ok: true },
    );
    assert.equal(calls.length, 9);
    assert.equal(delays.reduce((a, b) => a + b, 0), 50_000);
  });

  it("stops retrying when the time budget would be exceeded", async () => {
    const { calls, fetchImpl } = sequenceFetch([status(503)]);
    let clock = 0;
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
      retryDelaysMs: [4_000],
    });

    await assert.rejects(
      client.get("/products", { retries: 10, retryBudgetMs: 10_000 }),
      (error) => error instanceof ApiError && error.status === 503,
    );
    // Tries at 0 s, 4 s and 8 s; a fourth (12 s) would pass the 10 s budget.
    assert.equal(calls.length, 3);
  });

  it("wake() pings the health endpoint once and never throws", async () => {
    const urls = [];
    const client = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl: async (url) => {
        urls.push(url);
        throw new TypeError("still asleep");
      },
    });
    assert.doesNotThrow(() => client.wake());
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(urls, ["https://api.test/health/live"]);

    const broken = createApiClient({
      baseUrl: "https://api.test",
      fetchImpl: () => {
        throw new Error("sync failure");
      },
    });
    assert.doesNotThrow(() => broken.wake());
  });

  it("rejects invalid timeout and retry options", async () => {
    const { fetchImpl } = sequenceFetch([ok()]);
    const client = createApiClient({ baseUrl: "https://api.test", fetchImpl });

    await assert.rejects(client.get("/x", { timeoutMs: -1 }), TypeError);
    await assert.rejects(client.get("/x", { retries: 1.5 }), TypeError);
    await assert.rejects(client.get("/x", { retries: 99 }), TypeError);
    await assert.rejects(client.get("/x", { retries: 1, retryBudgetMs: -5 }), TypeError);
  });

  it("classifies which errors are worth retrying", () => {
    assert.equal(isRetryableApiError(new ApiNetworkError()), true);
    assert.equal(isRetryableApiError(new ApiTimeoutError(1000)), true);
    for (const code of [502, 503, 504]) {
      assert.equal(isRetryableApiError(new ApiError(code, "x")), true);
    }
    for (const code of [400, 404, 429, 500]) {
      assert.equal(isRetryableApiError(new ApiError(code, "x")), false);
    }
    assert.equal(isRetryableApiError(new TypeError("bug")), false);
  });
});
