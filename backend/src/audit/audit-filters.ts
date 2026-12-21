import { BadRequestException } from '@nestjs/common';
import { parseSearchTerm, type RawQueryValue } from '../common/pagination';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_FILTER_LENGTH = 80;

/** Parses `YYYY-MM-DD`; `endOfDay` makes the bound inclusive (UTC). */
export function parseDateFilter(
  value: RawQueryValue,
  name: string,
  endOfDay = false,
): Date | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  if (typeof value !== 'string' || !DATE_ONLY.test(value.trim())) {
    throw new BadRequestException(`${name} must be a date (YYYY-MM-DD).`);
  }
  const date = new Date(
    `${value.trim()}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`,
  );
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value.trim()
  ) {
    throw new BadRequestException(`${name} must be a valid date.`);
  }
  return date;
}

export function parseDateRange(from: RawQueryValue, to: RawQueryValue) {
  const start = parseDateFilter(from, 'from');
  const end = parseDateFilter(to, 'to', true);
  if (start && end && start > end) {
    throw new BadRequestException('from must be on or before to.');
  }
  return start || end
    ? { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) }
    : undefined;
}

export function parseIdFilter(
  value: RawQueryValue,
  name: string,
): number | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  if (typeof value !== 'string' || !/^\d{1,9}$/.test(value.trim())) {
    throw new BadRequestException(`${name} must be a positive whole number.`);
  }
  const parsed = Number(value.trim());
  if (parsed < 1) {
    throw new BadRequestException(`${name} must be a positive whole number.`);
  }
  return parsed;
}

/** Exact-match code filter such as an action name (letters, digits, _ . -). */
export function parseCodeFilter(
  value: RawQueryValue,
  name: string,
): string | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  if (
    typeof value !== 'string' ||
    value.trim().length > MAX_FILTER_LENGTH ||
    !/^[A-Za-z0-9_.-]+$/.test(value.trim())
  ) {
    throw new BadRequestException(`${name} is not a valid filter value.`);
  }
  return value.trim();
}

export function parseBooleanFilter(
  value: RawQueryValue,
  name: string,
): boolean | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new BadRequestException(`${name} must be true or false.`);
}

export { parseSearchTerm };

export type AuditLogFilters = {
  page?: RawQueryValue;
  limit?: RawQueryValue;
  actorId?: RawQueryValue;
  action?: RawQueryValue;
  targetType?: RawQueryValue;
  search?: RawQueryValue;
  from?: RawQueryValue;
  to?: RawQueryValue;
};

export type LoginHistoryFilters = {
  page?: RawQueryValue;
  limit?: RawQueryValue;
  userId?: RawQueryValue;
  success?: RawQueryValue;
  search?: RawQueryValue;
  from?: RawQueryValue;
  to?: RawQueryValue;
};
