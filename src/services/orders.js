import { api } from "./api.js";
import { authService } from "./auth.js";
import { getVerifiedAuthOptions } from "./authRequestOptions.js";

const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

function requiredString(value, field, maxLength) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || normalized.length > maxLength) {
    throw new Error(`${field} is required and must be within its allowed length.`);
  }
  return normalized;
}

export function buildCreateOrderPayload(customer, items) {
  const normalizedCustomer = {
    name: requiredString(customer?.name, "Name", 100),
    email: requiredString(customer?.email, "Email", 254).toLowerCase(),
    phone: requiredString(customer?.phone, "Phone", 20),
    address: requiredString(customer?.address, "Address", 300),
    city: requiredString(customer?.city, "City", 100),
    state: requiredString(customer?.state, "State", 100),
    pincode: requiredString(customer?.pincode, "PIN code", 20),
  };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedCustomer.email)) {
    throw new Error("Enter a valid email address.");
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    throw new Error("Your cart must contain between 1 and 100 products.");
  }

  const quantitiesById = new Map();
  const normalizedItems = items.map((item) => {
    const id = Number(item?.id);
    const quantity = Number(item?.quantity);

    if (!Number.isSafeInteger(id) || id < 1) {
      throw new Error(
        "A cart item has an invalid product ID. Remove that item before checkout.",
      );
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new Error("Product quantities must be whole numbers from 1 to 99.");
    }

    const totalQuantity = (quantitiesById.get(id) ?? 0) + quantity;
    if (totalQuantity > 99) {
      throw new Error("A product quantity cannot exceed 99.");
    }
    quantitiesById.set(id, totalQuantity);

    return { id, quantity };
  });

  return {
    customer: normalizedCustomer,
    items: normalizedItems,
    paymentMethod: "COD",
  };
}

function validateOrderListItem(order) {
  if (
    !order ||
    typeof order !== "object" ||
    !Number.isSafeInteger(order.id) ||
    order.id < 1
  ) {
    throw new TypeError("The order endpoint returned an invalid order.");
  }
  return order;
}

function validateCreatedOrder(order) {
  if (
    !order ||
    typeof order !== "object" ||
    !Number.isSafeInteger(order.id) ||
    order.id < 1 ||
    typeof order.orderNumber !== "string" ||
    !order.orderNumber.trim() ||
    !ORDER_STATUSES.includes(order.status) ||
    !Array.isArray(order.items) ||
    !order.payment ||
    order.payment.method !== "COD" ||
    order.payment.status !== "PENDING" ||
    !Number.isFinite(Number(order.totalAmount)) ||
    Number(order.totalAmount) < 0
  ) {
    throw new TypeError("The backend did not confirm a valid COD order.");
  }
  return order;
}

export function createOrdersService({
  apiClient = api,
  authentication = authService,
} = {}) {
  let pendingOrder = null;

  async function getMyOrders() {
    const result = await apiClient.get(
      "/orders/my-orders",
      await getVerifiedAuthOptions("customer", authentication),
    );

    if (!Array.isArray(result)) {
      throw new TypeError("The orders endpoint did not return an order list.");
    }
    return result.map(validateOrderListItem);
  }

  function createOrder(customer, items) {
    const payload = buildCreateOrderPayload(customer, items);
    if (pendingOrder) {
      return pendingOrder;
    }

    const request = Promise.resolve().then(async () => {
      const result = await apiClient.post(
        "/orders",
        payload,
        await getVerifiedAuthOptions("customer", authentication),
      );
      return validateCreatedOrder(result);
    });

    const trackedRequest = request.finally(() => {
      if (pendingOrder === trackedRequest) {
        pendingOrder = null;
      }
    });
    pendingOrder = trackedRequest;
    return trackedRequest;
  }

  return { getMyOrders, createOrder };
}

export const ordersService = createOrdersService();
