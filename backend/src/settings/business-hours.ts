import { BadRequestException } from '@nestjs/common';

export const WEEK_DAYS = [
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];
export type DayHours = {
  closed: boolean;
  open: string | null;
  close: string | null;
};
export type BusinessHours = { days: Record<WeekDay, DayHours> };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Validates opening hours (India time). Each of the seven days is required:
 * either closed, or open with open < close on the same day (HH:MM, 24h).
 * Unknown keys are rejected so nothing else can be stored in the JSON column.
 */
export function normalizeBusinessHours(value: unknown): BusinessHours | null {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('businessHours must be an object.');
  }
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== 'days')) {
    throw new BadRequestException('businessHours may only contain "days".');
  }
  const days = input.days as Record<string, unknown> | undefined;
  if (!days || typeof days !== 'object' || Array.isArray(days)) {
    throw new BadRequestException('businessHours.days must be an object.');
  }
  const unknownDay = Object.keys(days).find(
    (key) => !(WEEK_DAYS as readonly string[]).includes(key),
  );
  if (unknownDay) {
    throw new BadRequestException(
      `Unknown day "${unknownDay}" in business hours.`,
    );
  }

  const result = {} as Record<WeekDay, DayHours>;
  for (const day of WEEK_DAYS) {
    const entry = days[day] as Record<string, unknown> | undefined;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new BadRequestException(`Business hours for ${day} are required.`);
    }
    if (
      Object.keys(entry).some(
        (key) => !['closed', 'open', 'close'].includes(key),
      )
    ) {
      throw new BadRequestException(
        `Business hours for ${day} contain unknown fields.`,
      );
    }
    if (typeof entry.closed !== 'boolean') {
      throw new BadRequestException(`${day}: "closed" must be true or false.`);
    }
    if (entry.closed) {
      result[day] = { closed: true, open: null, close: null };
      continue;
    }
    if (typeof entry.open !== 'string' || !TIME.test(entry.open)) {
      throw new BadRequestException(
        `${day}: opening time must be HH:MM (24-hour).`,
      );
    }
    if (typeof entry.close !== 'string' || !TIME.test(entry.close)) {
      throw new BadRequestException(
        `${day}: closing time must be HH:MM (24-hour).`,
      );
    }
    if (entry.open >= entry.close) {
      throw new BadRequestException(
        `${day}: closing time must be after opening time.`,
      );
    }
    result[day] = { closed: false, open: entry.open, close: entry.close };
  }
  if (WEEK_DAYS.every((day) => result[day].closed)) {
    throw new BadRequestException(
      'Every day is marked closed. Use "Temporarily closed" instead.',
    );
  }
  return { days: result };
}
