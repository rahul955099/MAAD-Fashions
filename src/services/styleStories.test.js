import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "./api.js";
import { createStyleStoriesService } from "./styleStories.js";

const authentication = {
  restoreSession: async () => ({ status: "authenticated", hasToken: true }),
  isAuthenticated: () => true,
  getToken: () => "customer-token",
};

function createApiMock(handlers = {}) {
  const calls = [];
  async function invoke(method, path, body, options) {
    const call = { method, path, body, options };
    calls.push(call);
    const handler = handlers[method];
    if (handler instanceof Error) throw handler;
    return typeof handler === "function" ? handler(call) : handler;
  }
  return {
    calls,
    apiClient: {
      get: (path, options) => invoke("GET", path, undefined, options),
      post: (path, body, options) => invoke("POST", path, body, options),
    },
  };
}

describe("Style Stories service", () => {
  it("loads the current customer's stories with the customer auth context", async () => {
    const stories = [{ id: 3, productId: 7, rating: 5, status: "PENDING" }];
    const { apiClient, calls } = createApiMock({ GET: stories });
    const service = createStyleStoriesService({
      apiClient,
      authentication,
    });

    assert.deepEqual(await service.getMyStories(), stories);
    assert.equal(calls[0].path, "/style-stories/my-stories");
    assert.equal(calls[0].options.auth.context, "customer");
  });

  it("uploads supported media using multipart file without a manual content type", async () => {
    let captured;
    const { apiClient } = createApiMock({
      POST: (call) => {
        captured = call;
        return {
          success: true,
          url: "https://cdn.example.test/story.png",
          mediaType: "IMAGE",
        };
      },
    });
    const service = createStyleStoriesService({
      apiClient,
      authentication,
    });

    const result = await service.uploadMedia(
      new Blob(["image"], { type: "image/png" }),
      "IMAGE",
    );
    assert.equal(result.mediaType, "IMAGE");
    assert.equal(captured.path, "/style-stories/upload-image");
    assert.equal(captured.body.get("file").type, "image/png");
    assert.equal(captured.options.auth.context, "customer");
  });

  it("creates a story with only fields accepted by the DTO", async () => {
    const response = { id: 3, productId: 7, rating: 5, status: "PENDING" };
    const { apiClient, calls } = createApiMock({ POST: response });
    const service = createStyleStoriesService({
      apiClient,
      authentication,
    });

    assert.deepEqual(
      await service.createStory({
        productId: "7",
        rating: "5",
        story: "  Lovely quality. ",
        occasion: "  Wedding ",
        mediaUrl: "",
        mediaType: "",
      }),
      response,
    );
    assert.deepEqual(calls[0].body, {
      productId: 7,
      rating: 5,
      story: "Lovely quality.",
      occasion: "Wedding",
    });
    assert.equal(calls[0].options.auth.context, "customer");
  });

  it("preserves validation and API failures", async () => {
    const { apiClient, calls } = createApiMock({
      POST: new ApiError(403, "A delivered purchase is required."),
    });
    const service = createStyleStoriesService({
      apiClient,
      authentication,
    });
    await assert.rejects(
      service.createStory({ productId: 7, rating: 5, story: "Thanks!" }),
      (error) => error instanceof ApiError && error.status === 403,
    );
    assert.equal(calls.length, 1);

    await assert.rejects(
      service.createStory({ productId: 7, rating: 0, story: "" }),
      /rating/,
    );
    assert.equal(calls.length, 1);
  });
});
