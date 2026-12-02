import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseStoredCart } from "./CartContext.js";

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
