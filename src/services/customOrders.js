import { api } from "./api.js";
import { authService } from "./auth.js";
import { getVerifiedAuthOptions } from "./authRequestOptions.js";

const CUSTOM_ORDER_STATUSES = [
  "PENDING",
  "REVIEWING",
  "ACCEPTED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];

function optionalString(value, field, maxLength) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (normalized.length > maxLength) {
    throw new Error(`${field} must be ${maxLength} characters or fewer.`);
  }
  return normalized;
}

export function buildCustomOrderPayload(form) {
  const name = optionalString(form?.name, "Name", 100);
  const phone = optionalString(form?.phone, "Phone", 20);
  const dressType = optionalString(form?.dressType, "Dress type", 100);
  const fabric = optionalString(form?.fabric, "Fabric", 100);
  const color = optionalString(form?.color, "Preferred colour", 100);
  const requirements = optionalString(form?.requirements, "Requirements", 5000);
  const designName = optionalString(form?.productName, "Design name", 150);
  const designCategory = optionalString(
    form?.productCategory,
    "Design category",
    100,
  );

  if (!name || !phone || !dressType || !fabric || !requirements) {
    throw new Error(
      "Name, phone, dress type, fabric, and requirements are required.",
    );
  }

  const details = [
    `Customer name: ${name}.`,
    `Contact phone: ${phone}.`,
    designName ? `Selected design: ${designName}.` : "",
    designCategory ? `Design category: ${designCategory}.` : "",
    `Requirements: ${requirements}`,
  ].filter(Boolean);

  if (designName) {
    const designPrice = Number(form.productPrice);
    if (
      !Number.isFinite(designPrice) ||
      designPrice < 0 ||
      designPrice > 99_999_999.99
    ) {
      throw new Error("The selected design price is invalid.");
    }
    details.splice(
      details.length - 1,
      0,
      `Displayed design price: ${designPrice.toFixed(2)}.`,
    );
  }

  const description = details.join("\n");
  if (description.length > 5000) {
    throw new Error("Custom order details are too long.");
  }

  return {
    description,
    dressType,
    fabric,
    ...(color ? { color } : {}),
    measurements: { notes: requirements },
  };
}

function validateCustomOrder(order) {
  if (
    !order ||
    typeof order !== "object" ||
    !Number.isSafeInteger(order.id) ||
    order.id < 1
  ) {
    throw new TypeError("The custom orders endpoint returned an invalid order.");
  }
  if (
    order.status != null &&
    !CUSTOM_ORDER_STATUSES.includes(order.status)
  ) {
    throw new TypeError("The custom order has an unsupported status.");
  }
  return order;
}

export function createCustomOrdersService({
  apiClient = api,
  authentication = authService,
} = {}) {
  let pendingSubmission = null;
  let pendingPayload = "";

  async function getMyCustomOrders() {
    const result = await apiClient.get(
      "/custom-orders/my-orders",
      await getVerifiedAuthOptions("customer", authentication),
    );
    if (!Array.isArray(result)) {
      throw new TypeError(
        "The custom orders endpoint did not return an order list.",
      );
    }
    return result.map(validateCustomOrder);
  }

  function createCustomOrder(form) {
    const payload = buildCustomOrderPayload(form);
    const payloadKey = JSON.stringify(payload);
    if (pendingSubmission) {
      if (pendingPayload === payloadKey) return pendingSubmission;
      throw new Error("Another custom order submission is already in progress.");
    }

    const request = Promise.resolve().then(async () => {
      const result = await apiClient.post(
        "/custom-orders",
        payload,
        await getVerifiedAuthOptions("customer", authentication),
      );
      return validateCustomOrder(result);
    });
    const trackedRequest = request.finally(() => {
      if (pendingSubmission === trackedRequest) {
        pendingSubmission = null;
        pendingPayload = "";
      }
    });
    pendingSubmission = trackedRequest;
    pendingPayload = payloadKey;
    return trackedRequest;
  }

  return { getMyCustomOrders, createCustomOrder };
}

export const customOrdersService = createCustomOrdersService();
