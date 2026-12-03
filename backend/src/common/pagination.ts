import { BadRequestException } from '@nestjs/common';

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;
export const MAX_PAGE = 10_000;
export const MAX_SEARCH_LENGTH = 100;

export type PaginationParams = {
  page: number;
  limit: number;
  skip: number;
  take: number;
};

export type PaginatedResult<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

/**
 * Raw query-string values as Express delivers them. A repeated parameter
 * (for example `?page=1&page=2`) arrives as an array and is rejected.
 */
export type RawQueryValue = string | string[] | undefined;

export type PaginationQuery = {
  page?: RawQueryValue;
  limit?: RawQueryValue;
};

function isProvided(value: RawQueryValue): boolean {
  return value !== undefined;
}

function parsePositiveInteger(
  value: RawQueryValue,
  name: string,
  fallback: number,
  max: number,
): number {
  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) {
    throw new BadRequestException(`${name} must be a positive whole number.`);
  }

  const parsed = Number(value.trim());

  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new BadRequestException(`${name} must be between 1 and ${max}.`);
  }

  return parsed;
}

/**
 * Pagination is opt-in for backward compatibility: when neither `page` nor
 * `limit` is supplied, this returns `null` and callers keep returning the
 * original unpaginated array.
 */
export function parsePagination(
  query: PaginationQuery,
): PaginationParams | null {
  if (!isProvided(query.page) && !isProvided(query.limit)) {
    return null;
  }

  const page = parsePositiveInteger(query.page, 'page', DEFAULT_PAGE, MAX_PAGE);
  const limit = parsePositiveInteger(
    query.limit,
    'limit',
    DEFAULT_PAGE_LIMIT,
    MAX_PAGE_LIMIT,
  );

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    take: limit,
  };
}

/**
 * Normalizes an optional free-text query parameter. Blank values are treated
 * as "not provided" so `?search=` behaves like no search.
 */
export function parseSearchTerm(
  value: RawQueryValue,
  name = 'search',
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new BadRequestException(`${name} must be a single value.`);
  }

  const trimmed = value.trim();

  if (!trimmed) {
    return undefined;
  }

  if (trimmed.length > MAX_SEARCH_LENGTH) {
    throw new BadRequestException(
      `${name} must be at most ${MAX_SEARCH_LENGTH} characters.`,
    );
  }

  return trimmed;
}

export function toPaginatedResult<T>(
  items: T[],
  total: number,
  pagination: PaginationParams,
): PaginatedResult<T> {
  return {
    items,
    page: pagination.page,
    limit: pagination.limit,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pagination.limit),
  };
}
