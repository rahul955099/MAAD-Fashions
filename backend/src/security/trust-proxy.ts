type TrustProxyEnvironment = {
  NODE_ENV?: string;
  TRUST_PROXY_HOPS?: string;
};

const MAX_TRUST_PROXY_HOPS = 3;

/**
 * Express "trust proxy" setting, as a hop count only.
 *
 * Each reverse proxy in front of the API appends the address it received the
 * request from to X-Forwarded-For. With N trusted hops, Express takes the
 * address that the outermost trusted proxy saw (N entries from the right).
 * Anything a client writes into the header itself sits further left and is
 * ignored. `true` (trust every entry, i.e. the client-controlled left-most
 * one) is deliberately not supported.
 *
 * TRUST_PROXY_HOPS:
 *  - unset, outside production: no proxy trusted (req.ip = socket address)
 *  - unset or invalid in production: startup error, so a deploy cannot
 *    silently put every visitor into one shared rate-limit bucket
 *  - "0": no proxy (API reached directly)
 *  - "1".."3": that many proxies. The right value for a host must be
 *    measured on staging (docs/RENDER_DEPLOYMENT.md, "client IP check").
 */
export function resolveTrustProxy(
  env: TrustProxyEnvironment = process.env,
): number | false {
  const raw = (env.TRUST_PROXY_HOPS ?? '').trim();

  if (raw === '') {
    if (env.NODE_ENV === 'production') {
      throw new Error(
        'TRUST_PROXY_HOPS must be set in production: the number of reverse proxies in front of the API (0 if none).',
      );
    }
    return false;
  }

  if (!/^\d$/.test(raw) || Number(raw) > MAX_TRUST_PROXY_HOPS) {
    throw new Error(
      `TRUST_PROXY_HOPS must be a whole number from 0 to ${MAX_TRUST_PROXY_HOPS}.`,
    );
  }

  const hops = Number(raw);
  return hops === 0 ? false : hops;
}
