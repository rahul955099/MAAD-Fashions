import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api.js";
import {
  createCatalogService,
  filterCatalogItems,
} from "./catalog.js";

function createApiMock(responses) {
  const calls = [];

  return {
    calls,
    apiClient: {
      get: async (path, options) => {
        calls.push({ path, options });
        const response = await responses.shift();
        if (response instanceof Error) {
          throw response;
        }
        return response;
      },
    },
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

const product = {
  id: 8,
  name: "Silk Evening Dress",
  description: "Hand-finished silk.",
  price: "2499.50",
  category: "Dresses",
  subCategory: null,
  stock: 5,
  isActive: true,
  images: [{ id: 2, url: "https://cdn.example.test/dress.jpg", altText: "Dress" }],
  videos: [{ id: 7, url: "https://cdn.example.test/dress.mp4", title: "Details" }],
};

describe("catalog service", () => {
  it("loads the public product list using the backend route", async () => {
    const { apiClient, calls } = createApiMock([[product]]);
    const catalog = createCatalogService(apiClient);

    const products = await catalog.getProducts();

    assert.equal(calls[0].path, "/products");
    // Public read: no auth, and safe to retry while the backend wakes up.
    assert.deepEqual(calls[0].options, { retries: 8, retryBudgetMs: 75_000 });
    assert.equal(products[0].id, 8);
    assert.equal(products[0].price, 2499.5);
    assert.equal(products[0].images[0].url, product.images[0].url);
    assert.equal(products[0].videos[0].url, product.videos[0].url);
  });

  it("loads one product by numeric id from the detail route", async () => {
    const { apiClient, calls } = createApiMock([product]);
    const catalog = createCatalogService(apiClient);

    const result = await catalog.getProductById("8");

    assert.equal(calls[0].path, "/products/8");
    assert.equal(result.id, 8);
    assert.throws(() => catalog.getProductById("not-an-id"), TypeError);
  });

  it("filters by backend category and subcategory fields and searches locally", () => {
    const products = [
      product,
      {
        ...product,
        id: 9,
        name: "Festive Kids Dress",
        description: "A colorful festive outfit.",
        category: "Kids Wear",
        subCategory: "Festive",
      },
    ];

    assert.deepEqual(
      filterCatalogItems(products, {
        category: "Kids Wear",
        subCategory: "festive",
        search: "KIDS",
      }).map((item) => item.id),
      [9],
    );
    assert.deepEqual(
      filterCatalogItems(products, { search: "silk" }).map((item) => item.id),
      [8],
    );
  });

  it("returns an empty list without inventing products", async () => {
    const { apiClient } = createApiMock([[]]);
    const catalog = createCatalogService(apiClient);

    assert.deepEqual(await catalog.getProducts(), []);
  });

  it("preserves network failures for callers to display and retry", async () => {
    const networkError = new TypeError("offline");
    const { apiClient, calls } = createApiMock([networkError, []]);
    const catalog = createCatalogService(apiClient);

    await assert.rejects(catalog.getProducts(), (error) => error === networkError);
    assert.deepEqual(await catalog.getProducts(), []);
    assert.equal(calls.length, 2);
  });

  it("preserves HTTP errors rather than treating them as empty results", async () => {
    const httpError = new ApiError(500, "Catalog unavailable");
    const { apiClient } = createApiMock([httpError]);
    const catalog = createCatalogService(apiClient);

    await assert.rejects(
      catalog.getProducts(),
      (error) => error === httpError && error.status === 500,
    );
  });

  it("normalizes missing optional product fields safely", async () => {
    const { apiClient } = createApiMock([
      [{ id: 15, name: "Simple Dress", category: "Dresses", price: null }],
    ]);
    const catalog = createCatalogService(apiClient);

    const [result] = await catalog.getProducts();

    assert.equal(result.id, 15);
    assert.equal(result.description, "");
    assert.equal(result.price, 0);
    assert.equal(result.stock, 0);
    assert.deepEqual(result.images, []);
    assert.deepEqual(result.videos, []);
  });

  it("keeps only the sizes a product is offered in", async () => {
    const { apiClient } = createApiMock([
      [
        { id: 1, name: "Dress", category: "Dresses", sizes: [" M ", "XL", "m"] },
        { id: 2, name: "Saree", category: "Sarees", sizes: [] },
        { id: 3, name: "Old", category: "Dresses" },
      ],
    ]);
    const catalog = createCatalogService(apiClient);

    const [dress, saree, old] = await catalog.getProducts();

    assert.deepEqual(dress.sizes, ["M", "XL"]);
    assert.deepEqual(saree.sizes, []);
    assert.deepEqual(old.sizes, []);
  });

  it("deduplicates concurrent requests without caching completed results", async () => {
    const pending = deferred();
    const { apiClient, calls } = createApiMock([pending.promise, [product]]);
    const catalog = createCatalogService(apiClient);

    const first = catalog.getProducts();
    const duplicate = catalog.getProducts();
    assert.equal(calls.length, 0);

    await Promise.resolve();
    assert.equal(calls.length, 1);
    pending.resolve([product]);
    await Promise.all([first, duplicate]);

    await catalog.getProducts();
    assert.equal(calls.length, 2);
  });

  it("loads backend standalone videos and skips records without a URL", async () => {
    const { apiClient, calls } = createApiMock([
      [
        { id: 1, title: "Behind the seams", url: "https://cdn.example.test/a.mp4" },
        { id: 2, title: "No media", url: null },
      ],
    ]);
    const catalog = createCatalogService(apiClient);

    assert.deepEqual(await catalog.getStandaloneVideos(), [
      {
        id: 1,
        title: "Behind the seams",
        url: "https://cdn.example.test/a.mp4",
      },
    ]);
    assert.equal(calls[0].path, "/products/standalone-videos");
  });
});

describe("catalog discount prices", () => {
  it("charges the discount price and keeps the regular price for display", async () => {
    const { apiClient } = createApiMock([
      Promise.resolve([
        { id: 1, name: "A", price: "2499.50", salePrice: "1999.00" },
        { id: 2, name: "B", price: "1000.00", salePrice: null },
        // Not a real discount: ignored, the regular price is charged.
        { id: 3, name: "C", price: "500.00", salePrice: "600.00" },
      ]),
    ]);
    const [a, b, c] = await createCatalogService(apiClient).getProducts();
    assert.equal(a.price, 1999);
    assert.equal(a.compareAtPrice, 2499.5);
    assert.equal(b.price, 1000);
    assert.equal(b.compareAtPrice, null);
    assert.equal(c.price, 500);
    assert.equal(c.compareAtPrice, null);
  });
});
