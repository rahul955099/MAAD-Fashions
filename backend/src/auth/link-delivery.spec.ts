import { undeliveredLinksAllowed } from './link-delivery';

describe('undeliveredLinksAllowed', () => {
  it('allows printed or copied links only for local development and tests', () => {
    expect(undeliveredLinksAllowed({ NODE_ENV: 'development' })).toBe(true);
    expect(undeliveredLinksAllowed({ NODE_ENV: 'test' })).toBe(true);
  });

  it.each([
    ['production', { NODE_ENV: 'production' }],
    ['staging', { NODE_ENV: 'staging' }],
    ['a different case', { NODE_ENV: 'Development' }],
    ['padding', { NODE_ENV: ' development ' }],
    ['empty', { NODE_ENV: '' }],
    ['unset', {}],
  ])('fails closed for %s', (_label, env) => {
    expect(undeliveredLinksAllowed(env)).toBe(false);
  });
});
