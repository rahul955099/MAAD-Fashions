import { ApiTimeoutError, isRetryableApiError } from "./api.js";

// After this long without an answer the page explains the wait instead of
// showing a bare spinner (a sleeping staging backend can take ~a minute).
export const SLOW_LOAD_NOTICE_MS = 4_000;

export const SLOW_LOAD_MESSAGE =
  "This is taking longer than usual. The store may be waking up — this can take up to a minute.";

export const SERVER_UNAVAILABLE_MESSAGE =
  "We couldn't reach the store right now. It may be starting up — please try again in a moment.";

export const SERVER_TIMEOUT_MESSAGE =
  "The store took too long to respond. It may be starting up — please try again in a moment.";

export const GENERIC_LOAD_MESSAGE =
  "Something went wrong while loading this product. Please try again.";

// Turns a failed product load into the page state: "not-found" (no retry,
// product is gone or hidden) or "error" with a customer-facing message.
export function describeProductLoadError(error) {
  if (error?.status === 404) {
    return { kind: "not-found", message: "" };
  }
  if (error instanceof ApiTimeoutError) {
    return { kind: "error", message: SERVER_TIMEOUT_MESSAGE, retryable: true };
  }
  if (isRetryableApiError(error)) {
    return { kind: "error", message: SERVER_UNAVAILABLE_MESSAGE, retryable: true };
  }
  return { kind: "error", message: GENERIC_LOAD_MESSAGE, retryable: true };
}
