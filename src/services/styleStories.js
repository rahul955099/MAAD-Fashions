import { api } from "./api.js";
import { authService } from "./auth.js";
import { getVerifiedAuthOptions } from "./authRequestOptions.js";

const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
]);

function isHttpsUrl(value) {
  if (typeof value !== "string") {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function validateStory(story) {
  if (
    !story ||
    typeof story !== "object" ||
    !Number.isSafeInteger(story.id) ||
    story.id < 1
  ) {
    throw new TypeError("The Style Stories endpoint returned an invalid story.");
  }
  return story;
}

export function createStyleStoriesService({
  apiClient = api,
  authentication = authService,
} = {}) {
  async function getMyStories() {
    const result = await apiClient.get(
      "/style-stories/my-stories",
      await getVerifiedAuthOptions("customer", authentication),
    );
    if (!Array.isArray(result)) {
      throw new TypeError("The Style Stories endpoint did not return a list.");
    }
    return result.map(validateStory);
  }

  async function uploadMedia(file, mediaType) {
    const allowedTypes =
      mediaType === "IMAGE"
        ? IMAGE_TYPES
        : mediaType === "VIDEO"
          ? VIDEO_TYPES
          : null;
    const maxSize = mediaType === "IMAGE" ? 5 * 1024 * 1024 : 50 * 1024 * 1024;
    if (
      !allowedTypes ||
      !file ||
      !allowedTypes.has(file.type) ||
      file.size <= 0 ||
      file.size > maxSize
    ) {
      throw new Error(`Select a valid Style Story ${mediaType?.toLowerCase() || "media"} file.`);
    }

    const body = new FormData();
    body.append("file", file);
    const path =
      mediaType === "IMAGE"
        ? "/style-stories/upload-image"
        : "/style-stories/upload-video";
    const result = await apiClient.post(
      path,
      body,
      await getVerifiedAuthOptions("customer", authentication),
    );

    if (
      !result ||
      typeof result !== "object" ||
      result.success !== true ||
      result.mediaType !== mediaType ||
      !isHttpsUrl(result.url)
    ) {
      throw new TypeError("The Style Story upload was not confirmed.");
    }
    return result;
  }

  async function createStory(form) {
    const productId = Number(form?.productId);
    const rating = Number(form?.rating);
    const story = typeof form?.story === "string" ? form.story.trim() : "";
    const occasion =
      typeof form?.occasion === "string" ? form.occasion.trim() : "";
    const mediaUrl =
      typeof form?.mediaUrl === "string" ? form.mediaUrl.trim() : "";
    const mediaType = form?.mediaType;

    if (!Number.isSafeInteger(productId) || productId < 1) {
      throw new Error("A valid product is required for a Style Story.");
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new Error("Select a rating from 1 to 5.");
    }
    if (!story || story.length > 5000) {
      throw new Error("Write a Style Story of 5000 characters or fewer.");
    }
    if (occasion.length > 100) {
      throw new Error("Occasion must be 100 characters or fewer.");
    }
    if (mediaUrl && (!isHttpsUrl(mediaUrl) || !["IMAGE", "VIDEO"].includes(mediaType))) {
      throw new Error("Choose a valid uploaded image or video.");
    }

    const payload = {
      productId,
      rating,
      story,
      ...(occasion ? { occasion } : {}),
      ...(mediaUrl ? { mediaUrl, mediaType } : {}),
    };
    const result = await apiClient.post(
      "/style-stories",
      payload,
      await getVerifiedAuthOptions("customer", authentication),
    );
    return validateStory(result);
  }

  return { getMyStories, uploadMedia, createStory };
}

export const styleStoriesService = createStyleStoriesService();
