import {
  frontendBaseUrl,
  parseSender,
  resolveMailProvider,
} from './mail.service';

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
        RESEND_API_KEY: 're_test_key',
        MAIL_FROM: 'MAAD Fashions <orders@example.com>',
      }),
    ).toBe('resend');
  });

  it('rejects unknown providers instead of silently dropping mail', () => {
    expect(() => resolveMailProvider({ MAIL_PROVIDER: 'smtp' })).toThrow(
      /must be resend, log or disabled/,
    );
  });

  describe('in production', () => {
    const prod = { NODE_ENV: 'production' };
    const resend = {
      ...prod,
      MAIL_PROVIDER: 'resend',
      RESEND_API_KEY: 're_live_key_123',
      MAIL_FROM: 'MAAD Fashions <orders@shop-domain.in>',
    };

    it('refuses to start when MAIL_PROVIDER is not set', () => {
      expect(() => resolveMailProvider(prod)).toThrow(
        /MAIL_PROVIDER must be set in production/,
      );
      expect(() =>
        resolveMailProvider({ ...prod, MAIL_PROVIDER: '  ' }),
      ).toThrow(/must be set in production/);
    });

    it('allows turning e-mail off only on purpose', () => {
      expect(resolveMailProvider({ ...prod, MAIL_PROVIDER: 'disabled' })).toBe(
        'disabled',
      );
    });

    it('accepts a complete Resend configuration', () => {
      expect(resolveMailProvider(resend)).toBe('resend');
      expect(
        resolveMailProvider({ ...resend, MAIL_FROM: 'orders@shop-domain.in' }),
      ).toBe('resend');
    });

    it.each([
      'orders@example.com',
      'Shop <orders@shop.example>',
      'orders@maad.invalid',
      'orders@localhost.localhost',
      'orders@maad.test',
    ])('refuses a sender on a reserved domain (%s)', (from) => {
      expect(() => resolveMailProvider({ ...resend, MAIL_FROM: from })).toThrow(
        /own verified sending domain/,
      );
    });

    it('refuses a missing or malformed API key without echoing it', () => {
      expect(() =>
        resolveMailProvider({ ...resend, RESEND_API_KEY: '' }),
      ).toThrow(/RESEND_API_KEY/);
      let message = '';
      try {
        resolveMailProvider({ ...resend, RESEND_API_KEY: 'sk_secret value' });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toMatch(/does not look like a Resend API key/);
      expect(message).not.toContain('sk_secret');
    });
  });

  describe('sender address (MAIL_FROM)', () => {
    it.each([
      ['orders@shop.in', 'orders@shop.in'],
      ['MAAD Fashions <orders@shop.in>', 'orders@shop.in'],
      ['  <orders@shop.in>  ', 'orders@shop.in'],
    ])('accepts %s', (raw, address) => {
      expect(parseSender(raw)).toBe(address);
    });

    it.each([
      [undefined],
      [''],
      ['orders'],
      ['orders@shop'],
      ['Name <orders@shop.in'],
      ['Name <a@b.in> <c@d.in>'],
      ['Name\r\nBcc: x@y.in <orders@shop.in>'],
      ['orders@shop.in\nBcc: x@y.in'],
    ])('rejects %j', (raw) => {
      expect(parseSender(raw)).toBeNull();
    });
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
