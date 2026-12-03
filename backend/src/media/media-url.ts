import { ValidateBy, ValidationOptions } from 'class-validator';

type MediaEnvironment = {
  NODE_ENV?: string;
  MEDIA_STORAGE?: string;
  PUBLIC_API_URL?: string;
};

const LOCAL_MEDIA_ENVIRONMENTS = new Set(['development', 'test']);

/**
 * Local disk media storage is a development convenience only. It is enabled
 * with MEDIA_STORAGE=local and is refused outright in production so uploads
 * there always go through the configured cloud provider.
 */
export function isLocalMediaEnabled(
  env: MediaEnvironment = process.env,
): boolean {
  if (env.MEDIA_STORAGE !== 'local') {
    return false;
  }

  if (!LOCAL_MEDIA_ENVIRONMENTS.has(env.NODE_ENV ?? '')) {
    throw new Error(
      'MEDIA_STORAGE=local is only allowed when NODE_ENV is development or test.',
    );
  }

  return true;
}

/**
 * Public URL prefix for locally stored media, e.g.
 * http://localhost:3000/uploads/ - or null when local media is disabled.
 */
export function getLocalMediaBaseUrl(
  env: MediaEnvironment = process.env,
): string | null {
  if (!isLocalMediaEnabled(env)) {
    return null;
  }

  const base = (env.PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new Error('PUBLIC_API_URL must be set when MEDIA_STORAGE=local.');
  }

  if (
    !['localhost', '127.0.0.1'].includes(parsed.hostname) ||
    parsed.username ||
    parsed.password
  ) {
    throw new Error(
      'PUBLIC_API_URL must point to localhost when MEDIA_STORAGE=local.',
    );
  }

  return `${base}/uploads/`;
}

function isHttps(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function isLocalMediaUrl(value: string, env: MediaEnvironment): boolean {
  const prefix = getLocalMediaBaseUrl(env);
  if (!prefix || !value.startsWith(prefix)) {
    return false;
  }

  try {
    const url = new URL(value);
    // Only plain generated file names inside the uploads directory.
    return /^\/uploads\/[a-z-]+\/[a-f0-9-]{36}\.[a-z0-9]{2,5}$/.test(
      url.pathname,
    );
  } catch {
    return false;
  }
}

/**
 * A media URL (image or video) is accepted when it is HTTPS, or - only in
 * local development with MEDIA_STORAGE=local - when it is a file served from
 * this API's own /uploads/ path.
 */
export function isAllowedMediaUrl(
  value: unknown,
  env: MediaEnvironment = process.env,
): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    return false;
  }

  return isHttps(value) || isLocalMediaUrl(value, env);
}

export function IsMediaUrl(validationOptions?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isMediaUrl',
      validator: {
        validate: (value: unknown) => isAllowedMediaUrl(value),
        defaultMessage: (args) =>
          `${args?.property ?? 'value'} must be a valid HTTPS media URL`,
      },
    },
    validationOptions,
  );
}
