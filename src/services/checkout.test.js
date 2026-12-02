import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createCheckoutCoordinator } from "./checkout.js";

describe("checkout coordinator", () => {
  it("retains the cart when order submission fails", async () => {
    let clearCount = 0;
    const checkout = createCheckoutCoordinator({
      orderClient: {
        createOrder: async () => {
          throw new Error("Insufficient stock.");
        },
      },
      clearCart: () => {
        clearCount += 1;
      },
    });

    await assert.rejects(checkout.placeOrder({}, []), /Insufficient stock/);
    assert.equal(clearCount, 0);
  });

  it("clears the cart only after the backend returns a confirmed order", async () => {
    const confirmedOrder = { id: 31, orderNumber: "MAAD-TEST" };
    let clearCount = 0;
    const checkout = createCheckoutCoordinator({
      orderClient: {
        createOrder: async () => confirmedOrder,
      },
      clearCart: () => {
        clearCount += 1;
      },
    });

    assert.equal(await checkout.placeOrder({}, []), confirmedOrder);
    assert.equal(clearCount, 1);
  });

  it("prevents duplicate submissions while the request is pending", async () => {
    let resolveOrder;
    const orderPromise = new Promise((resolve) => {
      resolveOrder = resolve;
    });
    let requestCount = 0;
    let clearCount = 0;
    const checkout = createCheckoutCoordinator({
      orderClient: {
        createOrder: () => {
          requestCount += 1;
          return orderPromise;
        },
      },
      clearCart: () => {
        clearCount += 1;
      },
    });

    const first = checkout.placeOrder({}, []);
    const duplicate = checkout.placeOrder({}, []);
    await Promise.resolve();
    assert.equal(requestCount, 1);
    resolveOrder({ id: 31, orderNumber: "MAAD-TEST" });
    await Promise.all([first, duplicate]);
    assert.equal(clearCount, 1);
  });
});
