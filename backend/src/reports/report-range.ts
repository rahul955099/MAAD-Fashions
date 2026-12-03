import { BadRequestException } from '@nestjs/common';
import type { RawQueryValue } from '../common/pagination';

/**
 * Reports use the business timezone, Asia/Kolkata (UTC+05:30, no daylight
 * saving). A "day" is 00:00-24:00 IST; order timestamps are stored in UTC.
 */
export const REPORT_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export const REPORT_PRESETS = [
  'today',
  '7d',
  '30d',
  '90d',
  '365d',
  'custom',
] as const;
export type ReportPreset = (typeof REPORT_PRESETS)[number];
const PRESET_DAYS: Record<Exclude<ReportPreset, 'custom'>, number> = {
  today: 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '365d': 365,
};
export const MAX_REPORT_DAYS = 366;
export const EARLIEST_REPORT_DATE = '2020-01-01';

export type ReportRange = {
  preset: ReportPreset;
  from: string; // YYYY-MM-DD (IST), inclusive
  to: string; // YYYY-MM-DD (IST), inclusive
  days: number;
  timezone: typeof REPORT_TIMEZONE;
  /** UTC instant of `from` 00:00 IST. */
  start: Date;
  /** UTC instant of the day after `to`, 00:00 IST (exclusive bound). */
  endExclusive: Date;
};

/** Calendar date in India for an instant. */
export function istDate(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant of 00:00 IST on a calendar date. */
export function istStartOfDay(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - IST_OFFSET_MS);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function daysBetweenInclusive(from: string, to: string): number {
  return (
    Math.round(
      (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
        DAY_MS,
    ) + 1
  );
}

function parseDate(value: RawQueryValue, name: string): string {
  if (typeof value !== 'string' || !DATE_ONLY.test(value.trim())) {
    throw new BadRequestException(`${name} must be a date (YYYY-MM-DD).`);
  }
  const date = value.trim();
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new BadRequestException(`${name} must be a valid date.`);
  }
  return date;
}

export function parseReportRange(
  query: { range?: RawQueryValue; from?: RawQueryValue; to?: RawQueryValue },
  now: Date = new Date(),
): ReportRange {
  const raw =
    query.range === undefined || query.range === '' ? '30d' : query.range;
  if (
    typeof raw !== 'string' ||
    !(REPORT_PRESETS as readonly string[]).includes(raw)
  ) {
    throw new BadRequestException(
      `range must be one of: ${REPORT_PRESETS.join(', ')}.`,
    );
  }
  const preset = raw as ReportPreset;
  const today = istDate(now);

  let from: string;
  let to: string;
  if (preset === 'custom') {
    from = parseDate(query.from, 'from');
    to = parseDate(query.to, 'to');
    if (from > to)
      throw new BadRequestException('from must be on or before to.');
    if (to > today)
      throw new BadRequestException('to cannot be in the future (India time).');
    if (from < EARLIEST_REPORT_DATE) {
      throw new BadRequestException(
        `from cannot be before ${EARLIEST_REPORT_DATE}.`,
      );
    }
    if (daysBetweenInclusive(from, to) > MAX_REPORT_DAYS) {
      throw new BadRequestException(
        `A custom range can cover at most ${MAX_REPORT_DAYS} days.`,
      );
    }
  } else {
    if (query.from !== undefined || query.to !== undefined) {
      throw new BadRequestException(
        'from/to are only allowed with range=custom.',
      );
    }
    to = today;
    from = addDays(today, -(PRESET_DAYS[preset] - 1));
  }

  return {
    preset,
    from,
    to,
    days: daysBetweenInclusive(from, to),
    timezone: REPORT_TIMEZONE,
    start: istStartOfDay(from),
    endExclusive: istStartOfDay(addDays(to, 1)),
  };
}

/** Every IST calendar date in the range, for gap-free chart series. */
export function eachDate(range: Pick<ReportRange, 'from' | 'to'>): string[] {
  const dates: string[] = [];
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

/** Timestamp literal for a raw query against a UTC `timestamp(3)` column. */
export function toUtcTimestamp(instant: Date): string {
  return instant.toISOString().replace('T', ' ').replace('Z', '');
}
