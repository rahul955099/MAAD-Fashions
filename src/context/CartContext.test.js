import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addLine,
  changeLineSize,
  findLineIndex,
  parseStoredCart,
  setOfferedSizes,
} from "./CartContext.js";

describe("stored cart parsing", () => {
  it("preserves valid numeric product IDs, quantities, and selected sizes", () => {
    const parsed = parseStoredCart(
      JSON.stringify([{ id: 27, quantity: "2", size: "M", price: 1200 }]),
    );

    assert.equal(parsed.recoveryRequired, false);
    assert.equal(parsed.error, "");
    assert.deepEqual(parsed.items, [
      { id: 27, quantity: 2, size: "M", price: 1200 },
    ]);
  });

  it("retains malformed entries so users can remove or correct them", () => {
    const malformedEntry = { name: "Unknown item", quantity: 0 };
    const parsed = parseStoredCart(
      JSON.stringify([malformedEntry, null, { id: 31, quantity: -2 }]),
    );

    assert.equal(parsed.recoveryRequired, false);
    assert.equal(parsed.items.length, 3);
    assert.equal(parsed.items[0].id, "invalid-cart-item-0");
    assert.equal(parsed.items[0].name, "Unknown item");
    assert.equal(parsed.items[0].quantity, 0);
    assert.equal(parsed.items[0].__invalidCartItem, undefined);
    assert.equal(parsed.items[1].__invalidCartItem, true);
    assert.equal(parsed.items[2].id, 31);
    assert.equal(parsed.items[2].quantity, -2);
  });

  it("requires explicit recovery for unreadable or non-list storage", () => {
    for (const value of ["{not json", JSON.stringify({ id: 1 })]) {
      const parsed = parseStoredCart(value);
      assert.deepEqual(parsed.items, []);
      assert.equal(parsed.recoveryRequired, true);
      assert.notEqual(parsed.error, "");
    }
  });
});

describe("cart lines by size", () => {
  const dress = { id: 7, name: "Dress", price: 1000, sizes: ["M", "L"] };

  it("keeps the same product in two sizes as two lines", () => {
    const items = [];
    addLine(items, { ...dress, size: "M" });
    addLine(items, { ...dress, size: "L" });
    addLine(items, { ...dress, size: "M" });
    assert.deepEqual(
      items.map((item) => [item.size, item.quantity]),
      [["M", 2], ["L", 1]],
    );
    assert.equal(findLineIndex(items, 7, "L"), 1);
    assert.equal(findLineIndex(items, "7", " M "), 0);
    assert.equal(findLineIndex(items, 7, "XL"), -1);
  });

  it("adds a product without sizes as one line with no size", () => {
    const items = [];
    addLine(items, { id: 3, name: "Saree", price: 2000, sizes: [] });
    addLine(items, { id: 3, name: "Saree", price: 2000, sizes: [] });
    assert.equal(items.length, 1);
    assert.equal(items[0].size, "");
    assert.equal(items[0].quantity, 2);
  });

  it("changes a line's size, merging with an existing line of that size", () => {
    const items = [];
    addLine(items, { ...dress, size: "" });
    addLine(items, { ...dress, size: "L" });
    assert.equal(changeLineSize(items, 7, "", "M"), true);
    assert.deepEqual(items.map((item) => item.size), ["M", "L"]);
    assert.equal(changeLineSize(items, 7, "M", "L"), true);
    assert.deepEqual(
      items.map((item) => [item.size, item.quantity]),
      [["L", 2]],
    );
    assert.equal(changeLineSize(items, 7, "XS", "L"), false);
  });

  it("refuses a merge above the quantity limit", () => {
    const items = [
      { id: 7, size: "M", quantity: 60 },
      { id: 7, size: "L", quantity: 60 },
    ];
    assert.equal(changeLineSize(items, 7, "M", "L"), false);
    assert.equal(items.length, 2);
  });

  it("records the offered sizes on every line of a product", () => {
    const items = [
      { id: 7, size: "M", quantity: 1 },
      { id: 7, size: "L", quantity: 1 },
      { id: 8, size: "", quantity: 1 },
    ];
    assert.equal(setOfferedSizes(items, 7, ["M", "L", "XL"]), true);
    assert.deepEqual(items[0].sizes, ["M", "L", "XL"]);
    assert.deepEqual(items[1].sizes, ["M", "L", "XL"]);
    assert.equal(items[2].sizes, undefined);
    assert.equal(setOfferedSizes(items, 99, ["S"]), false);
  });
});
