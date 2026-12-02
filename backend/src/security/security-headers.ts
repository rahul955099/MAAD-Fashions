import helmet from 'helmet';

export function createSecurityHeadersMiddleware() {
  return helmet({
    hsts: process.env.NODE_ENV === 'production' ? undefined : false,
  });
}
