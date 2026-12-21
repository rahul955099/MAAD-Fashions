/**
 * FRONTEND_URL lists the storefront origin(s), comma-separated, e.g.
 *
 *   FRONTEND_URL=https://maadfashions.com,https://www.maadfashions.com
 *
 * Every entry is allowed by CORS (exact match). The FIRST entry is the
 * canonical storefront: all links the API produces (e-mails, staff
 * invitations, Super Admin setup) use it.
 *
 * Plain module without Nest or service imports, so any file (CORS, mail,
 * admin team) can use it without creating an import cycle.
 */
export const DEVELOPMENT_FRONTEND_URL = 'http://localhost:5173';

type FrontendEnvironment = {
  NODE_ENV?: string;
  FRONTEND_URL?: string;
};

/** Split, trim, drop trailing slashes, blanks and duplicates; keep order. */
export function parseFrontendOrigins(value: string | undefined): string[] {
  const origins = (value ?? '')
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return [...new Set(origins)];
}

function assertFrontendOrigin(origin: string, production: boolean) {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error(`FRONTEND_URL entry is not a valid URL: ${origin}`);
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`FRONTEND_URL entry must use http or https: ${origin}`);
  }

  if (production && url.protocol !== 'https:') {
    throw new Error(`FRONTEND_URL must use https in production: ${origin}`);
  }

  // Plain host names only: rejects wildcards such as https://*.example.com.
  if (!/^(?:[a-z0-9-]+\.)*[a-z0-9-]+$|^\[[0-9a-f:.]+\]$/.test(url.hostname)) {
    throw new Error(
      `FRONTEND_URL entries must be lowercase origins without a path, query or default port: ${origin}`,
    );
  }

  // A bare origin is exactly scheme://host[:port]: no path, query, fragment,
  // credentials, upper-case host or redundant default port.
  if (url.origin !== origin) {
    throw new Error(
      `FRONTEND_URL entries must be lowercase origins without a path, query or default port: ${origin}`,
    );
  }
}

/** Validated origins. Throws on any invalid entry, or on none in production. */
export function frontendOrigins(
  env: FrontendEnvironment = process.env,
): string[] {
  const production = env.NODE_ENV === 'production';
  const origins = parseFrontendOrigins(env.FRONTEND_URL);

  for (const origin of origins) {
    assertFrontendOrigin(origin, production);
  }

  if (production && origins.length === 0) {
    throw new Error(
      'FRONTEND_URL must list the storefront origin(s) in production.',
    );
  }

  return origins;
}

/** Canonical storefront base URL for links: the first FRONTEND_URL origin. */
export function canonicalFrontendUrl(
  env: FrontendEnvironment = process.env,
): string {
  return frontendOrigins(env)[0] ?? DEVELOPMENT_FRONTEND_URL;
}
