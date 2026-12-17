import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, createApiClient } from "./api.js";
import { createAuthService } from "./auth.js";
import { createAdminProductsService } from "./adminProducts.js";

const adminAuthentication = {
  restoreSession: async () => ({ status: "authenticated", hasToken: true }),
  isAuthenticated: () => true,
  getToken: () => "mock-admin-token",
};

function createApiMock(handlers = {}) {
  const calls = [];

  async function invoke(method, path, body, options) {
    const call = { method, path, body, options };
    calls.push(call);

    const handler = handlers[method];
    if (typeof handler === "function") {
      return handler(call);
    }
    if (handler instanceof Error) {
      throw handler;
    }
    return handler;
  }

  return {
    calls,
    apiClient: {
      get: (path, options) => invoke("GET", path, undefined, options),
      post: (path, body, options) => invoke("POST", path, body, options),
      patch: (path, body, options) => invoke("PATCH", path, body, options),
      delete: (path, options) => invoke("DELETE", path, undefined, options),
    },
  };
}

function createValidForm(overrides = {}) {
  return {
    name: "Evening Dress",
    description: "A hand-finished design.",
    category: "Customised",
    subCategory: "Frock",
    price: "1299.50",
    stock: "4",
    images: [
      {
        id: 21,
        url: "https://cdn.example.test/dress.jpg",
        publicId: "maad/products/dress",
        altText: "Existing image metadata",
      },
    ],
    video: "https://cdn.example.test/dress.mp4",
    videoTitle: "Design details",
    status: "Active",
    ...overrides,
  };
}

function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 403 ? "Forbidden" : "Request failed",
    text: async () => (body === null ? "" : JSON.stringify(body)),
  };
}

describe("admin products service", () => {
  it("lists admin products from the protected route and preserves numeric IDs and media", async () => {
    const products = [
      {
        id: 42,
        name: "Evening Dress",
        price: "1299.50",
        isActive: false,
        images: [
          {
            id: 7,
            url: "https://cdn.example.test/dress.jpg",
            publicId: "maad/products/dress",
          },
        ],
        videos: [{ id: 8, url: "https://cdn.example.test/dress.mp4", title: "Video" }],
      },
    ];
    const { apiClient, calls } = createApiMock({ GET: products });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    assert.deepEqual(await service.listProducts(), products);
    assert.equal(calls[0].path, "/products/admin");
    assert.equal(calls[0].options.auth.context, "admin");
    assert.equal(calls[0].options.auth.token, "mock-admin-token");
  });

  it("returns an empty admin product list without substituting fixtures", async () => {
    const { apiClient } = createApiMock({ GET: [] });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    assert.deepEqual(await service.listProducts(), []);
  });

  it("accepts products with optional descriptions and media omitted", async () => {
    const result = [{ id: 2, name: "Simple Dress", isActive: true }];
    const { apiClient } = createApiMock({ GET: result });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    assert.deepEqual(await service.listProducts(), result);
  });

  it("preserves admin listing API failures", async () => {
    const failure = new ApiError(500, "Catalog unavailable");
    const { apiClient } = createApiMock({ GET: failure });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    await assert.rejects(
      service.listProducts(),
      (error) => error === failure && error.status === 500,
    );
  });

  it("creates products with only supported DTO fields", async () => {
    const response = { id: 5, name: "Evening Dress", images: [], videos: [] };
    const { apiClient, calls } = createApiMock({ POST: response });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    assert.deepEqual(await service.createProduct(createValidForm()), response);
    assert.equal(calls[0].path, "/products");
    assert.equal(calls[0].body.price, 1299.5);
    assert.equal(calls[0].body.subCategory, "Frock");
    assert.deepEqual(calls[0].body.images, [
      {
        url: "https://cdn.example.test/dress.jpg",
        publicId: "maad/products/dress",
      },
    ]);
    assert.equal(calls[0].body.video, "https://cdn.example.test/dress.mp4");
    assert.equal("altText" in calls[0].body.images[0], false);
    assert.equal(calls[0].options.auth.context, "admin");
  });

  it("rejects invalid create data before calling the API and preserves API failures", async () => {
    const failure = new ApiError(400, "Invalid product price.");
    const { apiClient, calls } = createApiMock({ POST: failure });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    await assert.rejects(
      service.createProduct(createValidForm({ price: "-1" })),
      /valid price/,
    );
    assert.equal(calls.length, 0);

    await assert.rejects(
      service.createProduct(createValidForm()),
      (error) => error === failure && error.status === 400,
    );
    assert.equal(calls.length, 1);
  });

  it("sends the opening stock when a product is created", async () => {
    const { apiClient, calls } = createApiMock({ POST: { id: 7, name: "Evening Dress" } });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    await service.createProduct(createValidForm({ stock: "4" }));
    assert.equal(calls[0].body.stock, 4);
    await assert.rejects(
      service.createProduct(createValidForm({ stock: "-1" })),
      /valid stock/,
    );
  });

  it("coalesces duplicate product submissions while the write is in flight", async () => {
    const responsePending = deferred();
    let markSubmitted;
    const submitted = new Promise((resolve) => {
      markSubmitted = resolve;
    });
    const { apiClient, calls } = createApiMock({
      POST: () => {
        markSubmitted();
        return responsePending.promise;
      },
    });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    const first = service.createProduct(createValidForm());
    const duplicate = service.createProduct(createValidForm());
    await submitted;

    assert.equal(calls.length, 1);
    responsePending.resolve({ id: 6, name: "Evening Dress" });
    await Promise.all([first, duplicate]);
  });

  it("publishes or hides a product by sending only the flag", async () => {
    const response = { id: 42, name: "Dress", images: [], videos: [] };
    const { apiClient, calls } = createApiMock({ PATCH: response });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    await service.setProductPublished(42, false);
    assert.equal(calls[0].path, "/products/42/published");
    assert.deepEqual(calls[0].body, { published: false });
    assert.equal(calls[0].options.auth.context, "admin");

    await assert.rejects(service.setProductPublished(42, "yes"), /true or false/);
    await assert.rejects(service.setProductPublished("x", true), /Product/);
    assert.equal(calls.length, 1);
  });

  it("updates products by numeric ID and preserves an unchanged attached video", async () => {
    const response = { id: 42, name: "Updated Dress", images: [], videos: [] };
    const { apiClient, calls } = createApiMock({ PATCH: response });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    await service.updateProduct(42, createValidForm(), {
      includeProductVideo: false,
    });

    assert.equal(calls[0].path, "/products/42");
    assert.equal(calls[0].options.auth.context, "admin");
    assert.equal("video" in calls[0].body, false);
    assert.equal("videoTitle" in calls[0].body, false);
    // Stock is changed only through Inventory (with history), never on edit,
    // so a stale form value can no longer overwrite the live stock.
    assert.equal("stock" in calls[0].body, false);
    await service.updateProduct(43, createValidForm({ stock: "not a number" }));
    assert.equal("stock" in calls[1].body, false);
    await assert.rejects(
      service.updateProduct("42x", createValidForm()),
      TypeError,
    );
  });

  it("supports video replacement in an update and preserves update failures", async () => {
    const failure = new ApiError(500, "Update failed");
    const { apiClient, calls } = createApiMock({ PATCH: failure });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    await assert.rejects(
      service.updateProduct(42, createValidForm(), {
        includeProductVideo: true,
      }),
      (error) => error === failure && error.status === 500,
    );
    assert.equal(calls[0].body.video, "https://cdn.example.test/dress.mp4");
  });

  it("deletes products only after the backend confirms deletion", async () => {
    const { apiClient, calls } = createApiMock({
      DELETE: { success: true, message: "Product deleted successfully" },
    });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    await service.deleteProduct(42);
    assert.equal(calls[0].path, "/products/42");
    assert.equal(calls[0].options.auth.context, "admin");

    const failing = createAdminProductsService({
      apiClient: createApiMock({
        DELETE: new ApiError(409, "Product is referenced by an order"),
      }).apiClient,
      authentication: adminAuthentication,
    });
    await assert.rejects(
      failing.deleteProduct(42),
      (error) => error instanceof ApiError && error.status === 409,
    );
  });

  it("uploads image and video files as multipart field file without setting Content-Type", async () => {
    const calls = [];
    const apiClient = createApiClient({
      baseUrl: "https://api.example.test",
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return jsonResponse(201, {
          success: true,
          url: "https://cdn.example.test/uploaded-media",
          publicId: "maad/media/uploaded",
        });
      },
    });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });
    const image = new Blob(["image"], { type: "image/png" });
    const video = new Blob(["video"], { type: "video/mp4" });

    await service.uploadProductImage(image);
    await service.uploadProductVideo(video);

    assert.equal(calls[0].url, "https://api.example.test/products/upload-image");
    assert.equal(calls[1].url, "https://api.example.test/products/upload-video");
    for (const call of calls) {
      assert.equal(call.init.method, "POST");
      assert.equal(call.init.headers.get("Authorization"), "Bearer mock-admin-token");
      assert.equal(call.init.headers.has("Content-Type"), false);
      assert.equal(call.init.body instanceof FormData, true);
      assert.equal(call.init.body.get("file").type, call === calls[0] ? "image/png" : "video/mp4");
    }
  });

  it("lists, creates, and deletes standalone videos on supported routes", async () => {
    const standaloneVideo = {
      id: 12,
      title: "New collection",
      url: "https://cdn.example.test/collection.mp4",
      productId: null,
    };
    const listedVideos = [
      standaloneVideo,
      {
        id: 13,
        title: null,
        url: "https://cdn.example.test/untitled.mp4",
        productId: null,
      },
    ];
    const { apiClient, calls } = createApiMock({
      GET: listedVideos,
      POST: standaloneVideo,
      DELETE: { success: true, message: "Standalone video deleted successfully." },
    });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });

    assert.deepEqual(await service.listStandaloneVideos(), listedVideos);
    assert.deepEqual(
      await service.createStandaloneVideo(" New collection ", standaloneVideo.url),
      standaloneVideo,
    );
    await service.deleteStandaloneVideo(12);

    assert.deepEqual(
      calls.map(({ method, path }) => [method, path]),
      [
        ["GET", "/products/standalone-videos"],
        ["POST", "/products/standalone-video"],
        ["DELETE", "/products/standalone-videos/12"],
      ],
    );
    assert.deepEqual(calls[1].body, {
      title: "New collection",
      url: standaloneVideo.url,
    });

    const failing = createAdminProductsService({
      apiClient: createApiMock({
        POST: new ApiError(400, "Video title is required"),
      }).apiClient,
      authentication: adminAuthentication,
    });
    await assert.rejects(
      failing.createStandaloneVideo("New collection", standaloneVideo.url),
      (error) => error instanceof ApiError && error.status === 400,
    );
  });

  it("omits optional video and unsupported category fields when empty", async () => {
    const { apiClient, calls } = createApiMock({
      POST: { id: 2, name: "Simple Dress" },
    });
    const service = createAdminProductsService({
      apiClient,
      authentication: adminAuthentication,
    });
    const form = createValidForm({
      category: "Dresses",
      subCategory: "",
      description: "",
      video: "",
      videoTitle: "",
      images: [{ url: "https://cdn.example.test/simple.jpg" }],
    });

    await service.createProduct(form);

    assert.equal(calls[0].body.description, null);
    assert.equal("subCategory" in calls[0].body, false);
    assert.equal("video" in calls[0].body, false);
    assert.equal("videoTitle" in calls[0].body, false);
    assert.deepEqual(calls[0].body.images, [
      { url: "https://cdn.example.test/simple.jpg" },
    ]);
  });

  it("invalidates only the admin session on 401 and keeps it on 403", async () => {
    async function runWithStatus(status) {
      const localStorage = createMemoryStorage({
        adminAccessToken: "admin-test-token",
        adminUser: JSON.stringify({ id: 1, role: "ADMIN" }),
        adminLoggedIn: "true",
        accessToken: "customer-test-token",
        user: JSON.stringify({ id: 2, role: "CUSTOMER" }),
      });
      const apiClient = createApiClient({
        baseUrl: "https://api.example.test",
        fetchImpl: async (url, init) => {
          if (url.endsWith("/auth/me")) {
            const token = new Headers(init.headers).get("Authorization");
            return jsonResponse(200, {
              id: token === "Bearer admin-test-token" ? 1 : 2,
              role: token === "Bearer admin-test-token" ? "ADMIN" : "CUSTOMER",
            });
          }
          return jsonResponse(status, { message: "Protected request rejected" });
        },
      });
      const authentication = createAuthService({
        apiClient,
        localStorage,
        sessionStorage: createMemoryStorage(),
        eventTarget: null,
      });
      const service = createAdminProductsService({ apiClient, authentication });

      await authentication.restoreSession("customer");
      await assert.rejects(
        service.listProducts(),
        (error) => error instanceof ApiError && error.status === status,
      );
      return authentication.state;
    }

    const unauthorizedState = await runWithStatus(401);
    assert.equal(unauthorizedState.admin.status, "invalid");
    assert.equal(unauthorizedState.customer.status, "authenticated");

    const forbiddenState = await runWithStatus(403);
    assert.equal(forbiddenState.admin.status, "authenticated");
    assert.equal(forbiddenState.customer.status, "authenticated");
  });
});

describe("product payload: discount price and SKU", () => {
  it("sends an upper-case SKU and the discount price, or null to clear them", async () => {
    const { buildProductPayload } = await import("./adminProducts.js");
    const withBoth = buildProductPayload(
      createValidForm({ salePrice: "999", sku: " sar-001 " }),
    );
    assert.equal(withBoth.salePrice, 999);
    assert.equal(withBoth.sku, "SAR-001");

    const cleared = buildProductPayload(createValidForm({ salePrice: "", sku: "" }));
    assert.equal(cleared.salePrice, null);
    assert.equal(cleared.sku, null);
  });

  it("refuses a discount that is not below the price and an invalid SKU", async () => {
    const { buildProductPayload } = await import("./adminProducts.js");
    assert.throws(() => buildProductPayload(createValidForm({ salePrice: "1299.50" })), /lower/);
    assert.throws(() => buildProductPayload(createValidForm({ salePrice: "-1" })), /discount/);
    assert.throws(() => buildProductPayload(createValidForm({ sku: "A B<" })), /SKU/);
  });
});
