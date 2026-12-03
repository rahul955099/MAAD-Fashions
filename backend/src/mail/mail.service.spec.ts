import { frontendBaseUrl, resolveMailProvider } from './mail.service';

describe('mail provider selection', () => {
  it('is disabled unless a provider is chosen', () => {
    expect(resolveMailProvider({})).toBe('disabled');
    expect(resolveMailProvider({ MAIL_PROVIDER: '' })).toBe('disabled');
  });

  it('never allows the log provider in production', () => {
    expect(
      resolveMailProvider({ MAIL_PROVIDER: 'log', NODE_ENV: 'development' }),
    ).toBe('log');
    expect(() =>
      resolveMailProvider({ MAIL_PROVIDER: 'log', NODE_ENV: 'production' }),
    ).toThrow(/not allowed in production/);
  });

  it('requires an API key and a valid sender for Resend', () => {
    expect(() => resolveMailProvider({ MAIL_PROVIDER: 'resend' })).toThrow(
      /RESEND_API_KEY/,
    );
    expect(() =>
      resolveMailProvider({
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'key',
        MAIL_FROM: 'not-an-address',
      }),
    ).toThrow(/MAIL_FROM/);
    expect(
      resolveMailProvider({
        MAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'key',
        MAIL_FROM: 'MAAD Fashions <orders@example.com>',
      }),
    ).toBe('resend');
  });

  it('rejects unknown providers instead of silently dropping mail', () => {
    expect(() => resolveMailProvider({ MAIL_PROVIDER: 'smtp' })).toThrow(
      /must be resend, log or empty/,
    );
  });

  it('builds links from the first storefront origin', () => {
    expect(
      frontendBaseUrl({
        FRONTEND_URL: 'https://shop.example/, https://www.shop.example',
      }),
    ).toBe('https://shop.example');
    expect(frontendBaseUrl({})).toBe('http://localhost:5173');
  });
});
