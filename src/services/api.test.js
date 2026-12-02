import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ApiError,
  ApiNetworkError,
  createApiClient,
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
