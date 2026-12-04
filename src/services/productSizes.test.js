import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildProductPayload } from "./adminProducts.js";
import {
  MAX_PRODUCT_SIZES,
  hasValidSize,
  normalizeSizeList,
  offeredSizes,
  requiresSize,
  sizeChartRows,
} from "./productSizes.js";

describe("product sizes", () => {
  it("shows only the sizes a product is offered in, cleaned and deduplicated", () => {
    assert.deepEqual(offeredSizes({ sizes: [" M ", "XL", "m", "", 7] }), ["M", "XL"]);
    assert.deepEqual(offeredSizes({ sizes: [] }), []);
    assert.deepEqual(offeredSizes({}), []);
    assert.deepEqual(offeredSizes(null), []);
    assert.equal(requiresSize({ sizes: ["Free Size"] }), true);
    assert.equal(requiresSize({ sizes: [] }), false);
  });

  it("does not fall back to a universal size list", () => {
    // A saree without sizes must not show S/M/L/XL.
    assert.deepEqual(offeredSizes({ name: "Silk Saree", sizes: [] }), []);
    assert.deepEqual(sizeChartRows({ sizes: [] }), []);
  });

  it("accepts a cart line only with a size its product offers", () => {
    const product = { sizes: ["M", "XL"] };
    assert.equal(hasValidSize({ ...product, size: "M" }), true);
    assert.equal(hasValidSize({ ...product, size: " xl " }), true);
    assert.equal(hasValidSize({ ...product, size: "S" }), false);
    assert.equal(hasValidSize({ ...product, size: "" }), false);
    assert.equal(hasValidSize({ sizes: [], size: "" }), true);
    assert.equal(hasValidSize({ size: "" }), true, "unknown sizes are left to the server quote");
  });

  it("shows size-guide rows only for offered standard sizes", () => {
    assert.deepEqual(
      sizeChartRows({ sizes: ["m", "XL", "32"] }).map((row) => row.size),
      ["M", "XL"],
    );
  });

  it("validates admin size lists", () => {
    assert.deepEqual(normalizeSizeList([" S ", "M", "s", "2-3 Y"]), ["S", "M", "2-3 Y"]);
    assert.deepEqual(normalizeSizeList(null), []);
    assert.throws(() => normalizeSizeList("S"), /list/);
    assert.throws(() => normalizeSizeList([""]), /1-20/);
    assert.throws(() => normalizeSizeList(["<b>"]), /1-20/);
    assert.throws(() => normalizeSizeList(["x".repeat(21)]), /1-20/);
    const tooMany = Array.from({ length: MAX_PRODUCT_SIZES + 1 }, (_, i) => `${i + 1}`);
    assert.throws(() => normalizeSizeList(tooMany), /at most/);
  });
});

describe("admin product sizes payload", () => {
  const form = {
    name: "Silk Dress",
    description: "",
    category: "Dresses",
    subCategory: "",
    price: 1999,
    stock: 3,
    status: "Active",
    images: [{ url: "https://res.cloudinary.com/demo/image/upload/sample.jpg" }],
  };

  it("sends the offered sizes, an empty list to clear them, and nothing when absent", () => {
    assert.deepEqual(buildProductPayload({ ...form, sizes: ["S", " M ", "m"] }).sizes, ["S", "M"]);
    assert.deepEqual(buildProductPayload({ ...form, sizes: [] }).sizes, []);
    assert.equal("sizes" in buildProductPayload(form), false);
  });

  it("rejects invalid sizes before calling the API", () => {
    assert.throws(() => buildProductPayload({ ...form, sizes: ["<script>"] }), /size/);
  });
});
