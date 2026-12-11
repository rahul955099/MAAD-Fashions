import {
  buildInvitationEmail,
  effectiveInvitationStatus,
  invitationUrl,
} from './invitation-helpers';

describe('invitation helpers', () => {
  const now = new Date('2026-12-10T12:00:00Z');

  it('treats a pending invitation past expiry as expired', () => {
    expect(
      effectiveInvitationStatus(
        { status: 'PENDING', expiresAt: new Date('2026-12-10T11:59:59Z') },
        now,
      ),
    ).toBe('EXPIRED');
    expect(
      effectiveInvitationStatus(
        { status: 'PENDING', expiresAt: new Date('2026-12-11T00:00:00Z') },
        now,
      ),
    ).toBe('PENDING');
    // Final states are never rewritten.
    for (const status of ['ACCEPTED', 'REVOKED', 'EXPIRED']) {
      expect(
        effectiveInvitationStatus(
          { status, expiresAt: new Date('2020-01-01') },
          now,
        ),
      ).toBe(status);
    }
  });

  it('puts the token in the fragment of the canonical storefront link', () => {
    expect(
      invitationUrl('tok_123', {
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://maadfashions.com,https://www.maadfashions.com',
      }),
    ).toBe('https://maadfashions.com/admin/accept-invitation#token=tok_123');
    expect(invitationUrl('tok_123', { NODE_ENV: 'development' })).toBe(
      'http://localhost:5173/admin/accept-invitation#token=tok_123',
    );
  });

  it('builds a plain e-mail with the link, role and expiry, and no password', () => {
    const message = buildInvitationEmail({
      to: 'a@example.com',
      name: 'Ravi\r\nBcc: evil@example.com',
      role: 'ORDER_MANAGER',
      link: 'https://maadfashions.com/admin/accept-invitation#token=abc',
    });
    expect(message.to).toBe('a@example.com');
    expect(message.subject).not.toMatch(/[\r\n]/);
    expect(message.text).toContain('Order Manager');
    expect(message.text).toContain('72 hours');
    expect(message.text).toContain('#token=abc');
    expect(message.text).toContain('Hello Ravi Bcc: evil@example.com,');
    // Only a link: no password or credential is ever e-mailed.
    expect(message.text).not.toMatch(/password is|temporary password/i);
  });
});
