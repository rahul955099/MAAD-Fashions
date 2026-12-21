import { frontendBaseUrl } from '../mail/mail.service';
import { setupUrl } from './admin-team.service';

const PRODUCTION = {
  NODE_ENV: 'production',
  FRONTEND_URL: 'https://maadfashions.com/,https://www.maadfashions.com',
};

describe('links use the canonical (first) storefront origin', () => {
  it('builds staff invitation / setup links on the apex domain', () => {
    expect(setupUrl('tok_123', PRODUCTION)).toBe(
      'https://maadfashions.com/admin/setup-account#token=tok_123',
    );
  });

  it('builds e-mail links on the same origin', () => {
    expect(frontendBaseUrl(PRODUCTION)).toBe('https://maadfashions.com');
  });

  it('keeps the local default in development', () => {
    expect(setupUrl('tok_123', { NODE_ENV: 'development' })).toBe(
      'http://localhost:5173/admin/setup-account#token=tok_123',
    );
  });
});
