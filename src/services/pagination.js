// Shared helpers for the backend's opt-in pagination.
//
// List endpoints return a plain array when no `page`/`limit` is sent (the
// original behaviour used by existing pages). When `page` or `limit` is sent
// they return `{ items, page, limit, total, totalPages }`.

export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;
export const MAX_SEARCH_LENGTH = 100;

function positiveInteger(value, name, fallback, max) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new RangeError(`${name} must be a whole number from 1 to ${max}.`);
  }
  return parsed;
}

/**
 * Builds `?page=..&limit=..&filter=..` for a paginated list request.
 * Blank filters are omitted. `page` and `limit` are always sent so the
 * backend returns the paginated envelope.
 */
export function buildPageQuery({ page, limit, ...filters } = {}) {
  const params = new URLSearchParams();
  params.set("page", String(positiveInteger(page, "Page", 1, 10_000)));
  params.set(
    "limit",
    String(positiveInteger(limit, "Limit", DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT)),
  );

  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (!text) continue;
    if (text.length > MAX_SEARCH_LENGTH) {
      throw new RangeError(
        `${key} must be ${MAX_SEARCH_LENGTH} characters or fewer.`,
      );
    }
    params.set(key, text);
  }

  return `?${params.toString()}`;
}

function nonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

/**
 * Validates a paginated envelope and optionally maps each item.
 */
export function parsePageResponse(value, name, mapItems = (items) => items) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    !Array.isArray(value.items) ||
    !nonNegativeInteger(value.page) ||
    value.page < 1 ||
    !nonNegativeInteger(value.limit) ||
    value.limit < 1 ||
    !nonNegativeInteger(value.total) ||
    !nonNegativeInteger(value.totalPages)
  ) {
    throw new TypeError(`${name} did not return a valid page.`);
  }

  return {
    items: mapItems(value.items),
    page: value.page,
    limit: value.limit,
    total: value.total,
    totalPages: value.totalPages,
  };
}
