import { frontendOrigins } from '../config/frontend-origins';

const DEVELOPMENT_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
];

type CorsEnvironment = {
  NODE_ENV?: string;
  FRONTEND_URL?: string;
};

/**
 * Exact-match CORS allowlist: the FRONTEND_URL origins, plus the local Vite
 * ports outside production. No wildcard, no hard-coded deployed origin.
 */
export function getAllowedOrigins(
  env: CorsEnvironment = process.env,
): string[] {
  const production = env.NODE_ENV === 'production';

  return [
    ...new Set([
      ...(production ? [] : DEVELOPMENT_ORIGINS),
      ...frontendOrigins(env),
    ]),
  ];
}
