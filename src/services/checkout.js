import { ordersService } from "./orders.js";

export function createCheckoutCoordinator({
  orderClient = ordersService,
  clearCart,
} = {}) {
  if (typeof clearCart !== "function") {
    throw new TypeError("Checkout requires a cart clear function.");
  }

  let pendingSubmission = null;

  function placeOrder(customer, items, options = {}) {
    if (pendingSubmission) {
      return pendingSubmission;
    }

    const request = Promise.resolve()
      .then(() => orderClient.createOrder(customer, items, options))
      .then((order) => {
        clearCart();
        return order;
      });

    const trackedRequest = request.finally(() => {
      if (pendingSubmission === trackedRequest) {
        pendingSubmission = null;
      }
    });
    pendingSubmission = trackedRequest;
    return trackedRequest;
  }

  return { placeOrder };
}
