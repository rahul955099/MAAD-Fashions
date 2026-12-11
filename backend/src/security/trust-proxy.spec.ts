import { resolveTrustProxy } from './trust-proxy';

describe('resolveTrustProxy', () => {
  it('trusts no proxy when unset outside production', () => {
    expect(resolveTrustProxy({ NODE_ENV: 'development' })).toBe(false);
    expect(resolveTrustProxy({ NODE_ENV: 'test' })).toBe(false);
    expect(resolveTrustProxy({})).toBe(false);
  });

  it.each([undefined, '', '   '])(
    'refuses to start in production when TRUST_PROXY_HOPS is %p',
    (TRUST_PROXY_HOPS) => {
      expect(() =>
        resolveTrustProxy({ NODE_ENV: 'production', TRUST_PROXY_HOPS }),
      ).toThrow('TRUST_PROXY_HOPS must be set in production');
    },
  );

  it('treats "0" as no proxy, also in production', () => {
    expect(
      resolveTrustProxy({ NODE_ENV: 'production', TRUST_PROXY_HOPS: '0' }),
    ).toBe(false);
  });

  it.each([
    ['1', 1],
    ['2', 2],
    [' 3 ', 3],
  ])('accepts a hop count of %p', (TRUST_PROXY_HOPS, expected) => {
    expect(
      resolveTrustProxy({ NODE_ENV: 'production', TRUST_PROXY_HOPS }),
    ).toBe(expected);
  });

  it.each(['true', 'TRUE', '*', '-1', '4', '10', '1.5', '2x', 'loopback'])(
    'rejects %p (never "trust every proxy")',
    (TRUST_PROXY_HOPS) => {
      for (const NODE_ENV of ['production', 'development']) {
        expect(() => resolveTrustProxy({ NODE_ENV, TRUST_PROXY_HOPS })).toThrow(
          'TRUST_PROXY_HOPS must be a whole number from 0 to 3.',
        );
      }
    },
  );
});
