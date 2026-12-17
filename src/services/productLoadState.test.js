import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, ApiNetworkError, ApiTimeoutError } from "./api.js";
import {
  GENERIC_LOAD_MESSAGE,
  SERVER_TIMEOUT_MESSAGE,
  SERVER_UNAVAILABLE_MESSAGE,
  SLOW_LOAD_NOTICE_MS,
  describeProductLoadError,
} from "./productLoadState.js";

describe("product load state", () => {
  it("treats 404 as product not found, without a retry message", () => {
    assert.deepEqual(describeProductLoadError(new ApiError(404, "Not found")), {
      kind: "not-found",
      message: "",
    });
  });

  it("explains a timeout as the store possibly waking up", () => {
    const state = describeProductLoadError(new ApiTimeoutError(20_000));
    assert.equal(state.kind, "error");
    assert.equal(state.message, SERVER_TIMEOUT_MESSAGE);
    assert.equal(state.retryable, true);
  });

  for (const error of [
    new ApiNetworkError(),
    new ApiError(502, "Bad gateway"),
    new ApiError(503, "Service unavailable"),
    new ApiError(504, "Gateway timeout"),
  ]) {
    it(`explains ${error.name} ${error.status ?? ""} as unavailable`, () => {
      const state = describeProductLoadError(error);
      assert.equal(state.message, SERVER_UNAVAILABLE_MESSAGE);
      assert.match(state.message, /try again/);
    });
  }

  it("never shows raw server or code errors to customers", () => {
    for (const error of [
      new ApiError(500, "PrismaClientKnownRequestError: secret detail"),
      new TypeError("Invalid product response."),
      undefined,
    ]) {
      const state = describeProductLoadError(error);
      assert.equal(state.kind, "error");
      assert.equal(state.message, GENERIC_LOAD_MESSAGE);
    }
  });

  it("shows the slow-load notice well before the request times out", () => {
    assert.ok(SLOW_LOAD_NOTICE_MS > 0 && SLOW_LOAD_NOTICE_MS < 10_000);
  });
});
