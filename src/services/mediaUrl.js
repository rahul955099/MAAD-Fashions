import { API_BASE_URL } from "./api.js";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const LOCAL_UPLOAD_PATH = /^\/uploads\/[a-z-]+\/[a-f0-9-]{36}\.[a-z0-9]{2,5}$/;

function isLocalApi(apiBaseUrl) {
  try {
    const url = new URL(apiBaseUrl);
    return url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Image/video URLs are accepted when they are HTTPS. Only while the API
 * itself runs locally (development), files the API stored under /uploads/
 * on localhost are accepted too. Production builds use an HTTPS API, so the
 * local exception never applies there.
 */
export function isAllowedMediaUrl(
  value,
  { apiBaseUrl = API_BASE_URL, maxLength = 2048 } = {},
) {
  if (typeof value !== "string" || !value || value.length > maxLength) {
    return false;
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.username || url.password || !url.hostname) {
    return false;
  }

  if (url.protocol === "https:") {
    return true;
  }

  return (
    url.protocol === "http:" &&
    isLocalApi(apiBaseUrl) &&
    LOCAL_HOSTS.has(url.hostname) &&
    LOCAL_UPLOAD_PATH.test(url.pathname) &&
    !url.search &&
    !url.hash
  );
}
